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

import { api } from '@/lib/api'
import { useNotificationStore } from '@/stores/notification-store'

import { AnnouncementsSection } from '../announcements-section'

let client: QueryClient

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
  await user.type(
    screen.getByRole('textbox', { name: 'Chinese announcement summary' }),
    'A quick update.'
  )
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
  expect(dialog.getByText('A quick update.')).toBeVisible()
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

test('preserves localized titles, summaries and Markdown when saving and reopening an existing announcement', async () => {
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
  expect(JSON.parse(savedEnglish)[0]).toMatchObject({
    title: 'Updated title',
    summary: 'English summary',
    content: body,
    extra: '> Note',
    action: 'View models',
    href: '/pricing',
  })
  const savedChinese =
    writes.find((item) => item.key.endsWith('announcements_zh_tw'))?.value ?? ''
  expect(JSON.parse(savedChinese)[0]).toMatchObject({
    title: '中文标题',
    summary: '中文摘要',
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
