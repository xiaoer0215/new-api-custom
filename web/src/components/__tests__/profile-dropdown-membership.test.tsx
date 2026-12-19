import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, expect, it, vi } from 'vitest'

import { ProfileDropdown } from '../profile-dropdown'

const { useMembershipMock } = vi.hoisted(() => ({
  useMembershipMock: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => () => {},
}))
vi.mock('@/components/sign-out-dialog', () => ({
  SignOutDialog: () => null,
}))
vi.mock('@/hooks/use-dialog', () => ({
  default: () => [false, () => {}],
}))
vi.mock('@/hooks/use-sidebar-config', () => ({
  useIsSidebarModuleVisible: () => false,
}))
vi.mock('@/hooks/use-user-display', () => ({
  useUserDisplay: () => ({ displayName: 'Root User', roleLabel: 'User' }),
}))
vi.mock('@/features/subscriptions/hooks/use-membership', () => ({
  useMembership: useMembershipMock,
}))
vi.mock('@/hooks/use-system-config', () => ({
  useSystemConfig: () => ({
    favicon: '/favicon.png',
    logo: '/startup-logo.png',
    hasCustomLogo: true,
  }),
}))
vi.mock('@/lib/avatar', () => ({
  getUserAvatarFallback: () => 'R',
  getUserAvatarStyle: () => ({}),
  getUserAvatarUrl: () => null,
}))
vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { auth: { user: object } }) => unknown) =>
    selector({
      auth: {
        user: { id: 1, username: 'root', role: 0, group: 'auto' },
      },
    }),
}))

const language = createInstance()
await language.init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: {} } },
})

afterEach(() => {
  cleanup()
  useMembershipMock.mockReset()
})

it('keeps the PRO crown legible in both header and sidebar account controls', () => {
  useMembershipMock.mockReturnValue({ active: true })
  const { container } = render(
    <I18nextProvider i18n={language}>
      <>
        <ProfileDropdown />
        <ProfileDropdown showDetails />
      </>
    </I18nextProvider>
  )

  const crowns = container.querySelectorAll('svg.lucide-crown')
  expect(crowns).toHaveLength(2)
  for (const crown of crowns) {
    expect(crown).toHaveClass('size-3')
    expect(crown).toHaveAttribute('stroke-width', '2.5')
    expect(crown).toHaveAttribute('aria-hidden', 'true')
    expect(crown.parentElement).toHaveClass('size-4', 'rounded-full')
    expect(crown.parentElement?.parentElement).toHaveClass('rounded-full')
  }
})

it('shows a blue avatar ring and seal icon for standard accounts', async () => {
  useMembershipMock.mockReturnValue({ active: false })
  const { container } = render(
    <I18nextProvider i18n={language}>
      <ProfileDropdown showDetails />
    </I18nextProvider>
  )

  expect(container.querySelector('.bg-sky-400')).toBeInTheDocument()
  expect(container.querySelectorAll('svg.lucide-crown')).toHaveLength(0)
  expect(container.querySelectorAll('svg.lucide-badge')).toHaveLength(0)
  expect(container.querySelectorAll('img[src="/favicon.png"]')).toHaveLength(0)

  await userEvent
    .setup()
    .click(screen.getByRole('button', { name: 'Root User' }))

  expect(await screen.findByText('Standard Account')).toBeVisible()
  expect(screen.getByText('auto')).toBeVisible()
  expect(
    document.body.querySelectorAll('img[src="/favicon.png"]')
  ).toHaveLength(0)
  expect(document.body.querySelectorAll('svg.lucide-badge')).toHaveLength(0)
})
