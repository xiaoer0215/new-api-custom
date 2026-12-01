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
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import { STATUS_QUERY_KEY, type StatusData } from '@/lib/status-query'
import { useNotificationStore } from '@/stores/notification-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { AnnouncementsPanel } from '../announcements-panel'
import { DashboardAnnouncementController } from '../dashboard-announcement-controller'

let client: QueryClient
let status: StatusData

const announcement = {
  id: 42,
  content: 'A new dashboard feature is available.',
  publishDate: '2026-11-17T12:00:00Z',
  type: 'default' as const,
}

beforeEach(() => {
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
  window.localStorage.clear()
  window.sessionStorage.clear()
  useNotificationStore.setState({
    lastReadNotice: '',
    readAnnouncementKeys: [],
    closedUntilDate: null,
  })
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  status = { announcements_enabled: true, announcements: [announcement] }
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url !== '/api/status') throw new Error(`Unexpected request: ${url}`)
    return { data: { success: true, data: status } }
  })
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
  client.clear()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  window.localStorage.clear()
  window.sessionStorage.clear()
})

function renderAnnouncements(withPanel = false) {
  return render(
    <QueryClientProvider client={client}>
      <DashboardAnnouncementController />
      {withPanel && <AnnouncementsPanel />}
    </QueryClientProvider>
  )
}

test('automatically shows an enabled announcement and dismisses it for this session', async () => {
  const user = userEvent.setup()
  const firstView = renderAnnouncements()

  expect(await screen.findByText(announcement.content)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Got it' }))

  expect(screen.queryByText(announcement.content)).not.toBeInTheDocument()
  expect(useNotificationStore.getState().readAnnouncementKeys).toEqual([])
  firstView.unmount()

  renderAnnouncements()
  expect(screen.queryByText(announcement.content)).not.toBeInTheDocument()
  cleanup()
  window.sessionStorage.clear()
  renderAnnouncements()
  expect(await screen.findByText(announcement.content)).toBeVisible()
})

test('persists the do-not-show choice across sessions', async () => {
  const user = userEvent.setup()
  const firstView = renderAnnouncements()

  await screen.findByText(announcement.content)
  await user.click(
    screen.getByRole('checkbox', { name: "Don't show this announcement again" })
  )
  await user.click(screen.getByRole('button', { name: 'Got it' }))
  expect(useNotificationStore.getState().readAnnouncementKeys).toContain(
    'id:42'
  )

  firstView.unmount()
  window.sessionStorage.clear()
  renderAnnouncements()
  expect(screen.queryByText(announcement.content)).not.toBeInTheDocument()
})

test('keeps all pages in order while marking the first read and closes the whole batch for the session', async () => {
  status.announcements = [
    {
      ...announcement,
      id: 40,
      content: 'Third announcement',
      publishDate: '2026-11-15',
    },
    announcement,
    {
      ...announcement,
      id: 41,
      content: 'Second announcement',
      publishDate: '2026-11-16',
    },
  ]
  const user = userEvent.setup()
  const firstView = renderAnnouncements()
  await screen.findByText(announcement.content)
  expect(
    screen.getByRole('button', { name: 'Previous announcement' })
  ).toBeDisabled()
  await user.click(screen.getByRole('checkbox'))
  await user.click(screen.getByRole('button', { name: 'Next announcement' }))
  expect(screen.getByText('Second announcement')).toBeVisible()
  expect(screen.getByRole('checkbox')).not.toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Next announcement' }))
  expect(screen.getByText('Third announcement')).toBeVisible()
  expect(
    screen.getByRole('button', { name: 'Next announcement' })
  ).toBeDisabled()
  await user.click(
    screen.getByRole('button', { name: 'Previous announcement' })
  )
  expect(screen.getByText('Second announcement')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Got it' }))
  firstView.unmount()
  renderAnnouncements()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test.each([
  { enabled: false, items: [announcement] },
  { enabled: true, items: [] },
])(
  'does not auto-open for disabled or empty announcements: $enabled',
  async ({ enabled, items }) => {
    status = { announcements_enabled: enabled, announcements: items }
    renderAnnouncements()
    await waitFor(() =>
      expect(client.getQueryState(STATUS_QUERY_KEY)?.status).toBe('success')
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  }
)

test('closes an open announcement when the backend disables announcements', async () => {
  renderAnnouncements()
  await screen.findByText(announcement.content)
  act(() => {
    client.setQueryData(STATUS_QUERY_KEY, {
      ...status,
      announcements_enabled: false,
    })
  })
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
})

test('waits for fresh status instead of briefly showing stale cached announcements', async () => {
  window.localStorage.setItem(
    'status',
    JSON.stringify({
      announcements_enabled: true,
      announcements: [announcement],
    })
  )
  let resolveStatus:
    | ((value: { data: { success: boolean; data: StatusData } }) => void)
    | undefined
  vi.spyOn(api, 'get').mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveStatus = resolve
      })
  )

  renderAnnouncements()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await waitFor(() => expect(resolveStatus).toBeDefined())
  resolveStatus?.({
    data: {
      success: true,
      data: { announcements_enabled: false, announcements: [announcement] },
    },
  })
  await waitFor(() =>
    expect(client.getQueryState(STATUS_QUERY_KEY)?.status).toBe('success')
  )
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('expands additional information and allows reopening a dismissed announcement from the list', async () => {
  status.announcements = [
    { ...announcement, extra: 'No API changes are required.' },
  ]
  const user = userEvent.setup()
  renderAnnouncements(true)
  await screen.findByRole('dialog', { name: 'System Announcements' })
  expect(screen.getByText('No API changes are required.')).not.toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Show details' }))
  expect(screen.getByText('No API changes are required.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Hide details' })).toHaveAttribute(
    'aria-expanded',
    'true'
  )
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await user.click(
    screen.getByRole('button', { name: /A new dashboard feature is available/ })
  )
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(
    screen.getByRole('dialog', { name: 'System Announcements' })
  ).toBeVisible()
})
