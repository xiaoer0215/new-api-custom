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

const ModelSettings = lazyFeatureComponent(
  () => import('@/features/system-settings/models'),
  'ModelSettings'
)
const MODELS_DEFAULT_SECTION = 'global'
const MODELS_SECTION_IDS = [
  'global',
  'routing-reliability',
  'gemini',
  'claude',
  'grok',
  'channel-affinity',
  'model-deployment',
] as const

export const Route = createFileRoute(
  '/_authenticated/system-settings/models/$section'
)({
  beforeLoad: ({ params }) => {
    if (
      params.section === 'channel-affinity' ||
      params.section === 'routing-reliability'
    ) {
      throw redirect({
        to: '/system-settings/request-policies/$section',
        params: { section: 'routing' },
        replace: true,
      })
    }
    if (
      !MODELS_SECTION_IDS.includes(
        params.section as (typeof MODELS_SECTION_IDS)[number]
      )
    ) {
      throw redirect({
        to: '/system-settings/models/$section',
        params: { section: MODELS_DEFAULT_SECTION },
      })
    }
  },
  component: ModelSettings,
})
