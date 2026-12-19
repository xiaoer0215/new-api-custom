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
import { afterEach, expect, it, vi } from 'vitest'

import type { UserProfile } from '../../types'
import { ProfileHeader } from '../profile-header'

const { membershipState } = vi.hoisted(() => ({
  membershipState: { active: false },
}))

vi.mock('@/features/subscriptions/hooks/use-membership', () => ({
  useMembership: () => ({ active: membershipState.active }),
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

const profile: UserProfile = {
  id: 1,
  username: 'root',
  display_name: 'Root User',
  role: 1,
  group: 'auto',
  quota: 100,
  used_quota: 20,
  request_count: 3,
  status: 1,
  aff_count: 0,
  aff_quota: 0,
  aff_history_quota: 0,
  created_time: 1,
}

afterEach(() => {
  membershipState.active = false
})

it('shows a standard-account identity ring and retains the configured group', () => {
  const { container } = render(
    <ProfileHeader profile={profile} loading={false} />
  )

  expect(screen.getByText('Standard Account')).toBeVisible()
  expect(screen.getByText('auto')).toBeVisible()
  expect(container.querySelector('img[src="/favicon.png"]')).toBeNull()
  expect(container.querySelector('svg.lucide-badge')).toBeNull()
  expect(container.querySelector('.bg-sky-400')).toBeInTheDocument()
  expect(container.querySelector('svg.lucide-crown')).toBeNull()
})

it('uses a circular PRO crown marker on the profile avatar', () => {
  membershipState.active = true
  const { container } = render(
    <ProfileHeader profile={profile} loading={false} />
  )

  const crown = container.querySelector('svg.lucide-crown')
  expect(crown?.parentElement).toHaveClass('rounded-full')
  expect(crown?.parentElement?.parentElement).toHaveClass('rounded-full')
})
