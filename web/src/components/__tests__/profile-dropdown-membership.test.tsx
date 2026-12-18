import { cleanup, render } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, expect, it, vi } from 'vitest'

import { ProfileDropdown } from '../profile-dropdown'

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
  useMembership: () => ({ active: true }),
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
        user: { id: 1, username: 'root', role: 0, group: 'pro' },
      },
    }),
}))

const language = createInstance()
await language.init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: {} } },
})

afterEach(() => cleanup())

it('keeps the PRO crown legible in both header and sidebar account controls', () => {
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
    expect(crown.parentElement).toHaveClass('size-4')
  }
})
