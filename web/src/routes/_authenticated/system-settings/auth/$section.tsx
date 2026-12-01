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
import { createFileRoute, redirect } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const AuthSettings = lazyFeatureComponent(
  () => import('@/features/system-settings/auth'),
  'AuthSettings'
)
const AUTH_DEFAULT_SECTION = 'basic-auth'
const AUTH_SECTION_IDS = [
  'basic-auth',
  'oauth',
  'passkey',
  'bot-protection',
  'custom-oauth',
] as const

export const Route = createFileRoute(
  '/_authenticated/system-settings/auth/$section'
)({
  beforeLoad: ({ params }) => {
    if (
      !AUTH_SECTION_IDS.includes(
        params.section as (typeof AUTH_SECTION_IDS)[number]
      )
    ) {
      throw redirect({
        to: '/system-settings/auth/$section',
        params: { section: AUTH_DEFAULT_SECTION },
      })
    }
  },
  component: AuthSettings,
})
