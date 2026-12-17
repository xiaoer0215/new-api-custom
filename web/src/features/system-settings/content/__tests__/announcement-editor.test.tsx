import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { localizedAnnouncements } from '@/features/dashboard/lib/announcement-languages'
import { api } from '@/lib/api'
import { useNotificationStore } from '@/stores/notification-store'

import { AnnouncementsSection } from '../announcements-section'

let client: QueryClient

test('polishes a draft into the selected languages, saves both copies and resolves the reader locale', async () => {
  const user = userEvent.setup()
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.endsWith('/groups')
        ? { default: { ratio: 1 } }
        : ['editor-model'],
    },
  }))
  const versions = {
    fr: {
      title: 'Maintenance',
      content: 'Le service reprendra à 20 h.',
    },
    ja: {
      title: 'メンテナンス',
      content: '20時に再開します。',
    },
  }
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      choices: [
        {
          message: {
            content: JSON.stringify([
              {
                fr: { title: 'Bref', content: '20 h.' },
                ja: { title: '短報', content: '20時。' },
              },
              versions,
              {
                fr: { title: 'Avis', content: 'Reprise à 20 h.' },
                ja: { title: 'お知らせ', content: '20時に再開。' },
              },
            ]),
          },
        },
      ],
    },
  })
  const writes: Record<string, Record<string, unknown>[]> = {}
  vi.spyOn(api, 'put').mockImplementation(async (_, payload) => {
    const { key, value } = payload as { key: string; value: string }
    writes[key.replace('console_setting.', '')] = JSON.parse(value)
    return { data: { success: true } }
  })
  render(
    <QueryClientProvider client={client}>
      <AnnouncementsSection enabled data='[]' />
    </QueryClientProvider>
  )
  await user.click(screen.getByRole('button', { name: 'Add Announcement' }))
  await user.click(screen.getByRole('button', { name: 'Polish announcement' }))
  await user.type(
    screen.getByRole('textbox', { name: 'Announcement draft' }),
    '今晚八点恢复'
  )
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'First language' }),
    'fr'
  )
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Second language (optional)' }),
    'ja'
  )
  await user.click(screen.getByRole('button', { name: 'Polish announcement' }))
  await user.click(await screen.findByRole('button', { name: 'Option 2' }))
  await user.click(screen.getByRole('button', { name: 'Apply' }))
  expect(post.mock.calls[0][1]).toMatchObject({
    model: 'editor-model',
    messages: [
      { role: 'system', content: expect.stringContaining('American') },
      { role: 'user', content: expect.stringContaining('今晚八点恢复') },
    ],
  })
  expect(screen.getByRole('textbox', { name: '日本語 · Content' })).toHaveValue(
    versions.ja.content
  )
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(screen.getByRole('button', { name: 'Save Settings' }))
  await waitFor(() => expect(Object.keys(writes)).toHaveLength(3))
  expect(localizedAnnouncements(writes, 'ja')[0]).toMatchObject(versions.ja)
  expect(localizedAnnouncements(writes, 'fr')[0]).toMatchObject(versions.fr)
  expect(localizedAnnouncements(writes, 'en')[0]).toMatchObject(versions.fr)
})

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  localStorage.clear()
  useNotificationStore.setState({ readAnnouncementKeys: [] })
})
afterEach(() => {
  cleanup()
  client.clear()
  localStorage.clear()
})

test('formats selected text and previews headings, code blocks, font sizes and details without marking an announcement read', async () => {
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <AnnouncementsSection enabled data='[]' />
    </QueryClientProvider>
  )
  await user.click(screen.getByRole('button', { name: 'Add Announcement' }))
  await user.type(
    screen.getByRole('textbox', { name: 'Chinese announcement title' }),
    'Release notes'
  )
  expect(
    screen.queryByRole('textbox', { name: /announcement summary/i })
  ).toBeNull()
  await user.type(
    screen.getByRole('textbox', { name: 'Announcement link URL' }),
    '#models'
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Chinese announcement action' }),
    '查看模型'
  )
  const body = screen.getByRole('textbox', {
    name: 'Chinese announcement content',
  }) as HTMLTextAreaElement
  await user.type(body, 'Important')
  body.setSelectionRange(0, 9)
  const toolbar = within(
    screen.getByRole('toolbar', { name: 'Chinese announcement content' })
  )
  await user.click(toolbar.getByRole('button', { name: 'Bold' }))
  await waitFor(() => expect(body.value).toBe('**Important**'))
  body.setSelectionRange(body.value.length, body.value.length)
  await user.click(toolbar.getByRole('button', { name: 'Code block' }))
  await waitFor(() => expect(body.value).toContain('```json'))
  body.setSelectionRange(body.value.length, body.value.length)
  await user.selectOptions(
    toolbar.getByRole('combobox', { name: 'Font size' }),
    '18'
  )
  await waitFor(() => expect(body.value).toContain('font-size:18px'))
  await user.type(
    screen.getByRole('textbox', { name: 'Additional Information' }),
    'More information'
  )
  await user.click(
    screen.getByRole('button', { name: 'Preview Chinese announcement' })
  )
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByRole('heading', { name: 'Release notes' })).toBeVisible()
  expect(dialog.getByRole('link', { name: '查看模型' })).toHaveAttribute(
    'href',
    '#models'
  )
  expect(dialog.getByText('Important').tagName).toBe('STRONG')
  expect(dialog.getByText(/"your-model"/).closest('pre')).toBeVisible()
  expect(dialog.getByText('Text')).toHaveStyle({ fontSize: '18px' })
  expect(dialog.getByRole('checkbox')).toHaveAttribute('aria-disabled', 'true')
  await user.click(dialog.getByRole('button', { name: 'Show details' }))
  expect(dialog.getByText('More information')).toBeVisible()
  await user.click(dialog.getByRole('button', { name: 'Got it' }))
  expect(useNotificationStore.getState().readAnnouncementKeys).toEqual([])
})

test('drops legacy summaries and preserves localized titles and Markdown when saving and reopening an existing announcement', async () => {
  const user = userEvent.setup()
  const body = '## Details\n\n```json\n{"model":"example"}\n```'
  const base = [
    {
      id: 42,
      title: '中文标题',
      summary: '中文摘要',
      action: '查看模型',
      href: '/pricing',
      content: body,
      extra: '> Note',
      publishDate: '2026-11-17T12:00:00Z',
      type: 'default',
    },
  ]
  const english = [
    {
      ...base[0],
      title: 'English title',
      summary: 'English summary',
      action: 'View models',
      content: body,
    },
  ]
  const writes: { key: string; value: string }[] = []
  vi.spyOn(api, 'put').mockImplementation(async (url, payload) => {
    expect(url).toBe('/api/option/')
    writes.push(payload as { key: string; value: string })
    return { data: { success: true } }
  })
  const view = render(
    <QueryClientProvider client={client}>
      <AnnouncementsSection
        enabled
        data={JSON.stringify(base)}
        dataEn={JSON.stringify(english)}
      />
    </QueryClientProvider>
  )
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  fireEvent.change(
    screen.getByRole('textbox', { name: 'English announcement title' }),
    { target: { value: 'Updated title' } }
  )
  await user.click(
    screen.getByRole('button', { name: 'Preview English announcement' })
  )
  expect(
    within(screen.getByRole('dialog')).getByRole('heading', {
      name: 'Updated title',
    })
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Got it' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(screen.getByRole('button', { name: 'Save Settings' }))
  await waitFor(() => expect(writes).toHaveLength(3))
  const savedEnglish =
    writes.find((item) => item.key.endsWith('announcements_en'))?.value ?? ''
  expect(JSON.parse(savedEnglish)[0]).not.toHaveProperty('summary')
  expect(JSON.parse(savedEnglish)[0]).toMatchObject({
    title: 'Updated title',
    content: body,
    extra: '> Note',
    action: 'View models',
    href: '/pricing',
  })
  const savedChinese =
    writes.find((item) => item.key.endsWith('announcements_zh_tw'))?.value ?? ''
  expect(JSON.parse(savedChinese)[0]).toMatchObject({
    title: '中文标题',
    content: body,
    action: '查看模型',
    href: '/pricing',
  })
  view.unmount()
  render(
    <QueryClientProvider client={client}>
      <AnnouncementsSection enabled data={savedChinese} dataEn={savedEnglish} />
    </QueryClientProvider>
  )
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  expect(
    screen.getByRole('textbox', { name: 'English announcement title' })
  ).toHaveValue('Updated title')
  expect(
    screen.getByRole('textbox', { name: 'Chinese announcement content' })
  ).toHaveValue(body)
})
