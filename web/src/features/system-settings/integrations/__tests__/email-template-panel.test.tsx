/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, expect, it, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'
import { api } from '@/lib/api'

import type {
  EmailTemplate,
  EmailTemplateSnapshot,
} from '../email-template-api'
import {
  EMAIL_TEMPLATE_BUNDLE_PREFIX,
  EMAIL_TEMPLATE_IMPORT_PREFIX,
  parseEmailTemplateImportText,
} from '../email-template-import'
import { EmailTemplatePanel } from '../email-template-panel'

const verification: EmailTemplate = {
  event: 'verification',
  language: 'zh-CN',
  subject: '验证 {{.SystemName}} {{.Code}}',
  html: '<html><body>{{.SystemName}} {{.Code}} {{.Minutes}}</body></html>',
}
const defaultVerification: EmailTemplate = {
  event: 'verification',
  language: 'zh-CN',
  subject: 'Default verify {{.SystemName}} {{.Code}}',
  html: '<html><body>Default {{.SystemName}} {{.Code}} {{.Minutes}}</body></html>',
}
const passwordReset: EmailTemplate = {
  event: 'password_reset',
  language: 'zh-CN',
  subject: 'Reset {{.SystemName}} {{.Link}}',
  html: '<html><body>{{.SystemName}} {{.Link}} {{.Minutes}}</body></html>',
}
const traditionalVerification: EmailTemplate = {
  ...verification,
  language: 'zh-TW',
}

const notification: EmailTemplate = {
  event: 'user_notification',
  language: 'zh-CN',
  subject: '{{.SystemName}} {{.Title}}',
  html: '<p>{{.Content}}</p>',
}
const unsupported: EmailTemplate = {
  ...notification,
  event: 'unknown_event',
}
const topUp: EmailTemplate = {
  ...notification,
  event: 'topup_credited',
  subject: '{{.SystemName}}',
  html: '{{.Amount}} {{.PaidAmount}} {{.PaymentMethod}} {{.TradeNo}} {{.CompletedAt}}',
}
const warning: EmailTemplate = {
  ...topUp,
  event: 'quota_time_warning',
  html: '{{.Rate}} {{.Balance}} {{.Minutes}} {{.Tier}}',
}

function setup(
  withTicket = false,
  extra: EmailTemplate[] = [],
  inherited?: Record<string, string[]>
) {
  const snapshot: EmailTemplateSnapshot = {
    revision: 4,
    inherited,
    templates: withTicket
      ? [
          verification,
          passwordReset,
          {
            event: 'ticket_update',
            language: 'zh-CN',
            subject: '{{.Title}}',
            html: '<p>{{.SystemName}} {{.TicketID}} {{.TicketTitle}} {{.Status}} {{.Actor}} {{.Content}} {{.Link}} Original</p>',
          },
        ]
      : [verification, passwordReset, ...extra],
    defaults: [defaultVerification, passwordReset, ...extra],
  }
  const get = vi
    .spyOn(api, 'get')
    .mockResolvedValue({ data: { success: true, data: snapshot } })
  const put = vi.spyOn(api, 'put').mockImplementation(async (_url, body) => {
    const input = body as { revision: number; templates: EmailTemplate[] }
    return {
      data: {
        success: true,
        data: {
          revision: input.revision + 1,
          templates: input.templates,
          defaults: snapshot.defaults,
        },
      },
    }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <EmailTemplatePanel />
    </QueryClientProvider>
  )
  return { get, put, user: userEvent.setup() }
}

afterEach(() => vi.restoreAllMocks())

it('shows localized event and language labels while the selects are closed', async () => {
  i18next.addResourceBundle('zh', 'translation', zh.translation)
  try {
    await i18next.changeLanguage('zh')
    const { user } = setup(false, [notification])
    const event = await screen.findByRole('combobox', { name: '邮件事件' })
    expect(event).toHaveTextContent('邮箱验证')
    expect(
      screen.getByRole('combobox', { name: '模板语言' })
    ).toHaveTextContent('简体中文')
    await user.click(event)
    await user.click(await screen.findByRole('option', { name: '用户通知' }))
    expect(event).toHaveAttribute('aria-expanded', 'false')
    expect(event).toHaveTextContent('用户通知')
    expect(event).not.toHaveTextContent('user_notification')
    await act(() => i18next.changeLanguage('en'))
    expect(event).not.toHaveTextContent('用户通知')
    expect(
      screen.getByRole('combobox', { name: 'Template language' })
    ).toHaveTextContent('Simplified Chinese')
  } finally {
    await act(() => i18next.changeLanguage('en'))
    i18next.removeResourceBundle('zh', 'translation')
  }
})

it('shows the selected Traditional Chinese label after closing the language select', async () => {
  i18next.addResourceBundle('zh', 'translation', zh.translation)
  try {
    await i18next.changeLanguage('zh')
    const { user } = setup(false, [traditionalVerification])
    const language = await screen.findByRole('combobox', {
      name: '模板语言',
    })
    await user.click(language)
    await user.click(await screen.findByRole('option', { name: '繁体中文' }))
    expect(language).toHaveAttribute('aria-expanded', 'false')
    expect(language).toHaveTextContent('繁体中文')
  } finally {
    await act(() => i18next.changeLanguage('en'))
    i18next.removeResourceBundle('zh', 'translation')
  }
})

it('leaves pasted Go variables in the HTML editor instead of treating them as JSON', async () => {
  const { user } = setup()
  const html = await screen.findByLabelText('HTML template')
  await user.clear(html)
  await user.paste('{{.Code}}')
  expect(html).toHaveValue('{{.Code}}')
})

it('copies the current unsaved template in import format without posting any data', async () => {
  const { user, put } = setup()
  const post = vi.spyOn(api, 'post')
  const subject = 'Draft {{.SystemName}} "New"'
  fireEvent.change(await screen.findByLabelText('Email subject'), {
    target: { value: subject },
  })
  const copy = screen.getByRole('button', { name: 'Copy current template' })
  await user.click(copy)
  expect(await navigator.clipboard.readText()).toBe(
    EMAIL_TEMPLATE_IMPORT_PREFIX + JSON.stringify({ ...verification, subject })
  )
  fireEvent.change(screen.getByLabelText('HTML template'), {
    target: { value: 'invalid' },
  })
  expect(copy).toBeDisabled()
  expect(put).not.toHaveBeenCalled()
  expect(post).not.toHaveBeenCalled()
})

it('copies only supported built-in templates or the current set including drafts', async () => {
  const { user, put } = setup(false, [notification, unsupported])
  const subject = 'Draft {{.SystemName}}'
  fireEvent.change(await screen.findByLabelText('Email subject'), {
    target: { value: subject },
  })
  const menu = screen.getByRole('button', { name: 'Copy template set' })
  for (const [name, expected] of [
    ['All templates (3)', [defaultVerification, passwordReset, notification]],
    [
      'Current set including drafts (3)',
      [{ ...verification, subject }, passwordReset, notification],
    ],
  ] as const) {
    await user.click(menu)
    await user.click(await screen.findByRole('menuitem', { name }))
    const text = await navigator.clipboard.readText()
    expect(text.split(EMAIL_TEMPLATE_IMPORT_PREFIX)).toHaveLength(
      expected.length + 1
    )
    expect(parseEmailTemplateImportText(text)).toEqual(expected)
  }
  expect(put).not.toHaveBeenCalled()
})

it('copies an AI brief based on the actual event and language pairs without including draft HTML', async () => {
  const { user } = setup(false, [notification, unsupported])
  const html = await screen.findByLabelText('HTML template')
  fireEvent.change(html, {
    target: { value: 'DO NOT SHARE {{.Code}} {{.Minutes}}' },
  })
  await user.click(
    screen.getByRole('button', { name: 'Copy AI design prompt' })
  )
  const prompt = await navigator.clipboard.readText()
  expect(prompt).toContain('user_notification')
  expect(prompt).toContain('{{.Content}}')
  expect(prompt).not.toContain('quota_time_warning')
  expect(prompt).not.toContain('{{.Rate}}')
  expect(prompt).toContain('{{.LogoURL}}')
  expect(prompt).toContain(EMAIL_TEMPLATE_IMPORT_PREFIX)
  expect(prompt).not.toContain('affiliate_commission')
  expect(prompt).not.toContain('DO NOT SHARE')
})

it('offers all four dedicated events and keeps legacy placeholders out of the AI brief', async () => {
  const { user } = setup(false, [
    notification,
    topUp,
    {
      ...topUp,
      event: 'affiliate_commission',
      html: '{{.Commission}} {{.Percentage}} {{.CommissionKind}} {{.State}} {{.AvailableAt}} {{.Invitee}}',
    },
    {
      ...topUp,
      event: 'affiliate_withdrawal',
      html: '{{.RequestedAmount}} {{.PaidAmount}} {{.ReturnedAmount}} {{.AccountType}} {{.Status}} {{.ProcessedAt}} {{.WithdrawalID}}',
    },
    warning,
  ])
  await user.click(
    await screen.findByRole('button', { name: 'Copy AI design prompt' })
  )
  const prompt = await navigator.clipboard.readText()
  for (const [event, variable] of [
    ['topup_credited', 'CompletedAt'],
    ['affiliate_commission', 'CommissionKind'],
    ['affiliate_withdrawal', 'ReturnedAmount'],
    ['quota_time_warning', 'Tier'],
  ]) {
    expect(prompt).toContain(event)
    expect(prompt).toContain(`{{.${variable}}}`)
  }
  expect(prompt).not.toContain('examples under user_notification')
  expect(prompt).not.toMatch(/Invitee|WithdrawalID|TopUpAmount|ReviewNote/)
  await user.click(screen.getByRole('combobox', { name: 'Email event' }))
  for (const name of [
    'Top-up credited',
    'Referral commission',
    'Referral withdrawal',
    'Balance time warning',
  ]) {
    expect(
      await screen.findByRole('option', { name: `Email event: ${name}` })
    ).toBeVisible()
  }
})

it('enables a dedicated default on request while preserving other templates and their inheritance', async () => {
  const englishTopUp: EmailTemplate = { ...topUp, language: 'en' }
  const { user, put } = setup(
    false,
    [notification, topUp, englishTopUp, warning],
    {
      topup_credited: ['zh-CN'],
      quota_time_warning: ['zh-CN'],
    }
  )
  await user.click(await screen.findByRole('combobox', { name: 'Email event' }))
  await user.click(
    await screen.findByRole('option', { name: 'Email event: Top-up credited' })
  )
  expect(screen.getByRole('status')).toHaveTextContent(
    'currently uses the user notification template'
  )
  expect(screen.getByLabelText('HTML template')).toHaveValue(topUp.html)
  await user.click(screen.getByRole('button', { name: 'Save template' }))
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/option/email-templates', {
      revision: 4,
      templates: [
        verification,
        passwordReset,
        notification,
        topUp,
        englishTopUp,
      ],
    })
  )
})

it('saves imported drafts without activating untouched inherited templates', async () => {
  const { user, put } = setup(false, [notification, topUp, warning], {
    topup_credited: ['zh-CN'],
    quota_time_warning: ['zh-CN'],
  })
  const edited = { ...warning, subject: 'Warning {{.SystemName}}' }
  fireEvent.paste(await screen.findByLabelText('HTML template'), {
    clipboardData: {
      getData: () => JSON.stringify([edited, defaultVerification]),
    },
  })
  await user.click(
    await screen.findByRole('button', { name: 'Save all drafts (2)' })
  )
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/option/email-templates', {
      revision: 4,
      templates: [defaultVerification, passwordReset, notification, edited],
    })
  )
})

it('copies localized example text separately from the user notification template', async () => {
  i18next.addResourceBundle('zh', 'translation', zh.translation)
  try {
    await i18next.changeLanguage('zh')
    const { user, put } = setup(false, [notification])
    const post = vi.spyOn(api, 'post')
    await user.click(
      await screen.findByRole('button', { name: '复制整套模板' })
    )
    await user.click(
      await screen.findByRole('menuitem', { name: '复制用户通知示例文案' })
    )
    const examples = await navigator.clipboard.readText()
    expect(examples).not.toContain('user_notification')
    expect(examples).toContain('充值已到账')
    expect(examples).toContain('邀请奖励已到账')
    expect(examples).toContain('一位受邀用户已完成注册，您的推广账户已到账')
    expect(examples.match(/^标题: /gm)).toHaveLength(6)
    expect(examples.match(/^内容: /gm)).toHaveLength(6)
    expect(examples).toContain('推广返佣已入账')
    expect(examples).toContain('提现已部分支付')
    expect(examples).toContain('30 分钟')
    expect(examples).toContain('10 分钟')
    expect(examples).toContain('不得展示姓名')
    expect(examples).not.toContain(EMAIL_TEMPLATE_IMPORT_PREFIX)
    expect(put).not.toHaveBeenCalled()
    expect(post).not.toHaveBeenCalled()
  } finally {
    await act(() => i18next.changeLanguage('en'))
    i18next.removeResourceBundle('zh', 'translation')
  }
})

it('exports a JSON file containing only supported event templates', async () => {
  const { user } = setup(false, [notification, unsupported])
  const createURL = vi
    .spyOn(URL, 'createObjectURL')
    .mockReturnValue('blob:templates')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await user.click(
    await screen.findByRole('button', { name: 'Export full template bundle' })
  )
  const blob = createURL.mock.calls[0][0] as Blob
  const reader = new FileReader()
  const text = await new Promise<string>((resolve, reject) => {
    reader.addEventListener('load', () => resolve(String(reader.result)))
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsText(blob)
  })
  expect(JSON.parse(text)).toEqual({
    templates: [verification, passwordReset, notification],
  })
})

it('loads the selected event template when an administrator changes the event', async () => {
  const { user } = setup()
  const eventSelect = await screen.findByRole('combobox', {
    name: 'Email event',
  })
  await user.click(eventSelect)
  await user.keyboard('{ArrowDown}{Enter}')

  expect(await screen.findByLabelText('Email subject')).toHaveValue(
    passwordReset.subject
  )
  expect(screen.getByLabelText('HTML template')).toHaveValue(passwordReset.html)
})

it('keeps unsaved changes when switching between email events', async () => {
  const { user } = setup()
  const eventSelect = await screen.findByRole('combobox', {
    name: 'Email event',
  })
  fireEvent.change(await screen.findByLabelText('Email subject'), {
    target: { value: 'Unpublished {{.SystemName}} {{.Code}}' },
  })

  await user.click(eventSelect)
  await user.keyboard('{ArrowDown}{Enter}')
  expect(await screen.findByLabelText('Email subject')).toHaveValue(
    passwordReset.subject
  )

  await user.click(eventSelect)
  await user.keyboard('{ArrowUp}{Enter}')
  expect(await screen.findByLabelText('Email subject')).toHaveValue(
    'Unpublished {{.SystemName}} {{.Code}}'
  )
})

it('identifies missing variables and keeps preview, save and test blocked until corrected', async () => {
  setup()
  const html = await screen.findByLabelText('HTML template')
  fireEvent.change(html, { target: { value: '<p>{{.Code}}</p>' } })
  expect(await screen.findByRole('alert')).toHaveTextContent('{{.Minutes}}')
  for (const name of ['Save template', 'Preview', 'Send test email']) {
    expect(screen.getByRole('button', { name })).toBeDisabled()
  }
  fireEvent.change(html, { target: { value: '<p>{{ .Minutes }}</p>' } })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('button', { name: 'Save template' })).toBeEnabled()
})

it('pastes the matching event and subject as a draft without sending or saving', async () => {
  const { put } = setup()
  const post = vi.spyOn(api, 'post')
  const html = await screen.findByLabelText('HTML template')
  const draft = { ...passwordReset, subject: 'New subject {{.SystemName}}' }
  const clipboardData = {
    getData: () => `new-api-email-template:v1\r\n${JSON.stringify(draft)}`,
  }
  fireEvent.paste(html, { clipboardData })
  expect(screen.getByLabelText('Email subject')).toHaveValue(draft.subject)
  expect(html).toHaveValue(draft.html)
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.change(html, { target: { value: 'unfinished' } })
  fireEvent.paste(html, { clipboardData })
  expect(html).toHaveValue('unfinished')
  const confirmation = await screen.findByRole('alertdialog')
  fireEvent.keyDown(confirmation, { key: 'Escape', code: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  expect(html).toHaveValue('unfinished')
  expect(put).not.toHaveBeenCalled()
  expect(post).not.toHaveBeenCalled()
})

it('imports a template bundle by event and language and saves all drafts together', async () => {
  const { user, put } = setup()
  const post = vi.spyOn(api, 'post')
  const importedVerification: EmailTemplate = {
    ...verification,
    subject: 'Bundle verify {{.SystemName}} {{.Code}}',
    html: '<p>Bundle {{.SystemName}} {{.Code}} {{.Minutes}}</p>',
  }
  const importedPasswordReset: EmailTemplate = {
    ...passwordReset,
    subject: 'Bundle reset {{.SystemName}} {{.Link}}',
    html: '<p>Bundle {{.SystemName}} {{.Link}} {{.Minutes}}</p>',
  }
  const clipboardData = {
    getData: () =>
      `new-api-email-template-bundle:v1\n${JSON.stringify({
        templates: [importedPasswordReset, importedVerification],
      })}`,
  }
  const html = await screen.findByLabelText('HTML template')
  fireEvent.paste(html, { clipboardData })

  expect(await screen.findByLabelText('Email subject')).toHaveValue(
    importedPasswordReset.subject
  )
  expect(html).toHaveValue(importedPasswordReset.html)
  expect(
    await screen.findByRole('button', { name: 'Save all drafts (2)' })
  ).toBeEnabled()

  const eventSelect = screen.getByRole('combobox', { name: 'Email event' })
  await user.click(eventSelect)
  await user.keyboard('{ArrowUp}{Enter}')
  expect(await screen.findByLabelText('Email subject')).toHaveValue(
    importedVerification.subject
  )

  await user.click(screen.getByRole('button', { name: 'Save all drafts (2)' }))
  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  expect(put).toHaveBeenCalledWith('/api/option/email-templates', {
    revision: 4,
    templates: [importedVerification, importedPasswordReset],
  })
  expect(post).not.toHaveBeenCalled()
})

it('imports a local template bundle file into drafts without saving or sending', async () => {
  const { put } = setup()
  const post = vi.spyOn(api, 'post')
  const imported = {
    ...passwordReset,
    subject: 'File import {{.SystemName}} {{.Link}}',
    html: '<p>File {{.SystemName}} {{.Link}} {{.Minutes}}</p>',
  }
  const file = new File(['placeholder'], 'email-templates.txt', {
    type: 'text/plain',
  })
  Object.defineProperty(file, 'text', {
    value: async () =>
      `${EMAIL_TEMPLATE_BUNDLE_PREFIX}${JSON.stringify({ templates: [imported] })}`,
  })

  fireEvent.change(await screen.findByLabelText('Import template file'), {
    target: { files: [file] },
  })

  expect(await screen.findByLabelText('Email subject')).toHaveValue(
    imported.subject
  )
  expect(
    await screen.findByRole('button', { name: 'Save template' })
  ).toBeEnabled()
  expect(put).not.toHaveBeenCalled()
  expect(post).not.toHaveBeenCalled()
})

it('can replace a broken ticket draft after confirmation without saving or sending it', async () => {
  const ticket: EmailTemplate = {
    event: 'ticket_update',
    language: 'zh-CN',
    subject: '{{.Title}}',
    html: '<p>{{.SystemName}} {{.TicketID}} {{.TicketTitle}} {{.Status}} {{.Actor}} {{.Content}} {{.Link}}</p>',
  }
  const { user, put } = setup(true)
  const post = vi.spyOn(api, 'post')
  const html = await screen.findByLabelText('HTML template')
  const clipboardData = {
    getData: () => `new-api-email-template:v1\n${JSON.stringify(ticket)}`,
  }
  fireEvent.paste(html, { clipboardData })
  const broken = '<p>{{.SystemName}} {{.Link}}</p>'
  fireEvent.change(html, { target: { value: broken } })
  const warning = await screen.findByRole('alert')
  for (const field of [
    'TicketID',
    'TicketTitle',
    'Status',
    'Actor',
    'Content',
  ]) {
    expect(warning).toHaveTextContent(`{{.${field}}}`)
  }
  expect(screen.getByRole('button', { name: 'Save template' })).toBeDisabled()
  fireEvent.paste(html, { clipboardData })
  const confirm = within(await screen.findByRole('alertdialog'))
  expect(html).toHaveValue(broken)
  await user.click(confirm.getByRole('button', { name: 'Replace' }))
  await waitFor(() => expect(html).toHaveValue(ticket.html))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('button', { name: 'Preview' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Save template' })).toBeEnabled()
  expect(put).not.toHaveBeenCalled()
  expect(post).not.toHaveBeenCalled()
})

it('blocks templates that exceed the server UTF-8 byte limit', async () => {
  setup()
  const html = await screen.findByLabelText('HTML template')
  fireEvent.change(html, { target: { value: '你'.repeat(21_846) } })

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'HTML template is too large'
  )
  expect(screen.getByRole('button', { name: 'Save template' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled()
})

it('saves the modified subject and body with the current revision', async () => {
  const { user, put } = setup()
  const subject = await screen.findByLabelText('Email subject')
  fireEvent.change(subject, {
    target: { value: 'Changed {{.SystemName}} {{.Code}}' },
  })
  await user.click(screen.getByRole('button', { name: 'Save template' }))

  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  expect(put).toHaveBeenCalledWith('/api/option/email-templates', {
    revision: 4,
    templates: [
      { ...verification, subject: 'Changed {{.SystemName}} {{.Code}}' },
      passwordReset,
    ],
  })
})

it('previews the unsaved draft in a sandboxed frame', async () => {
  const { user } = setup()
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: { subject: 'Rendered subject', html: '<p>Safe preview</p>' },
    },
  })
  await screen.findByLabelText('HTML template')
  await user.click(screen.getByRole('button', { name: 'Preview' }))

  const frame = await screen.findByTitle('Email template preview')
  expect(frame).toHaveAttribute('sandbox', '')
  expect(frame).toHaveAttribute('srcdoc', '<p>Safe preview</p>')
  expect(post).toHaveBeenCalledWith(
    '/api/option/email-templates/preview',
    {
      event: 'verification',
      language: 'zh-CN',
      subject: verification.subject,
      html: verification.html,
    },
    { skipErrorHandler: true }
  )
})

it('restores the selected default and persists it', async () => {
  const { user, put } = setup()
  await screen.findByLabelText('Email subject')
  await user.click(screen.getByRole('button', { name: 'Restore default' }))

  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  expect(put).toHaveBeenCalledWith('/api/option/email-templates', {
    revision: 4,
    templates: [defaultVerification, passwordReset],
  })
  expect(await screen.findByLabelText('Email subject')).toHaveValue(
    defaultVerification.subject
  )
})

it('sends a real test email only after the recipient is confirmed', async () => {
  const { user } = setup()
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: null },
  })
  await screen.findByLabelText('Email subject')
  await user.click(screen.getByRole('button', { name: 'Send test email' }))
  const dialog = within(await screen.findByRole('alertdialog'))
  expect(post).not.toHaveBeenCalled()
  await user.type(dialog.getByLabelText('Test recipient'), 'qa@example.org')
  await user.click(dialog.getByRole('button', { name: 'Send test email' }))

  await waitFor(() => expect(post).toHaveBeenCalledOnce())
  expect(post).toHaveBeenCalledWith(
    '/api/option/email-templates/test',
    {
      event: 'verification',
      language: 'zh-CN',
      subject: verification.subject,
      html: verification.html,
      email: 'qa@example.org',
    },
    { skipErrorHandler: true, singleUseAuthorization: true }
  )
})
