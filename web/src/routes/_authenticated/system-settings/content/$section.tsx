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

const ContentSettings = lazyFeatureComponent(
  () => import('@/features/system-settings/content'),
  'ContentSettings'
)
const CONTENT_DEFAULT_SECTION = 'dashboard'
const CONTENT_SECTION_IDS = [
  'dashboard',
  'contact',
  'announcements',
  'top-notice',
  'api-endpoints',
  'api-info',
  'faq',
  'uptime-kuma',
  'status-page',
  'status-board',
  'chat',
  'drawing',
] as const

export const Route = createFileRoute(
  '/_authenticated/system-settings/content/$section'
)({
  beforeLoad: ({ params }) => {
    if (
      !CONTENT_SECTION_IDS.includes(
        params.section as (typeof CONTENT_SECTION_IDS)[number]
      )
    ) {
      throw redirect({
        to: '/system-settings/content/$section',
        params: { section: CONTENT_DEFAULT_SECTION },
      })
    }
  },
  component: ContentSettings,
})
