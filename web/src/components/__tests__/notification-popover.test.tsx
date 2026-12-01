import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'

import { NotificationPopover } from '../notification-popover'

function MobileNotificationPopover() {
  const [open, setOpen] = useState(false)

  return (
    <NotificationPopover
      open={open}
      onOpenChange={setOpen}
      unreadCount={2}
      activeTab='announcements'
      onTabChange={() => {}}
      notice='Current notice'
      announcements={[]}
      loading={false}
    />
  )
}

test('opens mobile notifications in a Sheet drawer from the retained bell button', async () => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 390,
  })
  const matchMedia = vi.fn().mockImplementation((media: string) => ({
    matches: media.includes('max-width: 767px'),
    media,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
  vi.stubGlobal('matchMedia', matchMedia)
  const user = userEvent.setup()
  render(<MobileNotificationPopover />)

  const trigger = await screen.findByRole('button', { name: 'Notifications' })
  expect(trigger).toHaveTextContent('2')
  await user.click(trigger)

  await waitFor(() => {
    expect(
      screen.getByRole('dialog', { name: 'System Announcements' })
    ).toBeVisible()
  })
  expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
})
