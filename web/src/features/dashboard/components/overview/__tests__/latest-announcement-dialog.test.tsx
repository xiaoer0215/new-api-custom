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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'

import { useNotificationStore } from '@/stores/notification-store'

import { LatestAnnouncementDialog } from '../latest-announcement-dialog'

const announcement = {
  id: 42,
  content: 'Scheduled platform maintenance',
  publishDate: '2026-10-06T12:00:00Z',
} as const

beforeEach(() => {
  localStorage.clear()
  useNotificationStore.setState({
    lastReadNotice: '',
    readAnnouncementKeys: [],
    closedUntilDate: null,
  })
})

test('shows only the read action and prevents the announcement from reopening', async () => {
  const onOpenChange = vi.fn()
  const firstView = render(
    <LatestAnnouncementDialog
      open
      onOpenChange={onOpenChange}
      announcement={announcement}
    />
  )

  expect(
    screen.getByRole('checkbox', {
      name: "Don't show this announcement again",
    })
  ).toBeInTheDocument()
  expect(screen.getByText(announcement.content)).toBeInTheDocument()

  await userEvent.click(
    screen.getByRole('checkbox', {
      name: "Don't show this announcement again",
    })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
  expect(onOpenChange.mock.calls.at(-1)?.[0]).toBe(false)
  expect(useNotificationStore.getState().readAnnouncementKeys).toContain(
    'id:42'
  )
  expect(useNotificationStore.getState().readAnnouncementKeys).toContain(
    'dialog:announcement:id:42'
  )

  firstView.unmount()
  render(
    <LatestAnnouncementDialog
      open
      onOpenChange={onOpenChange}
      announcement={announcement}
    />
  )
  expect(screen.queryByText(announcement.content)).not.toBeInTheDocument()
})

test('top notices do not collide with dashboard announcements sharing an id', async () => {
  useNotificationStore
    .getState()
    .markAnnouncementsRead(['id:42', 'dialog:announcement:id:42'])
  const onOpenChange = vi.fn()
  const firstView = render(
    <LatestAnnouncementDialog
      open
      onOpenChange={onOpenChange}
      announcement={announcement}
      source='top-notice'
    />
  )

  expect(screen.getByText(announcement.content)).toBeInTheDocument()
  await userEvent.click(
    screen.getByRole('checkbox', {
      name: "Don't show this announcement again",
    })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
  expect(useNotificationStore.getState().readAnnouncementKeys).toContain(
    'dialog:top-notice:id:42'
  )

  firstView.unmount()
  render(
    <LatestAnnouncementDialog
      open
      onOpenChange={onOpenChange}
      announcement={announcement}
      source='top-notice'
    />
  )
  expect(screen.queryByText(announcement.content)).not.toBeInTheDocument()
})
