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
import z from 'zod'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const Dashboard = lazyFeatureComponent(
  () => import('@/features/dashboard'),
  'Dashboard'
)
const DASHBOARD_DEFAULT_SECTION = 'overview'
const DASHBOARD_SECTION_IDS = ['overview', 'models', 'flow', 'users'] as const

export const Route = createFileRoute('/_authenticated/dashboard/$section')({
  validateSearch: z.object({
    range: z
      .union([z.literal(7), z.literal(30)])
      .optional()
      .catch(undefined),
    metric: z
      .enum(['tokens', 'requests', 'credits', 'input', 'output', 'all'])
      .optional()
      .catch(undefined),
    unit: z.enum(['day', 'hour']).optional().catch(undefined),
  }),
  beforeLoad: ({ params }) => {
    if (
      !DASHBOARD_SECTION_IDS.includes(
        params.section as (typeof DASHBOARD_SECTION_IDS)[number]
      )
    ) {
      throw redirect({
        to: '/dashboard/$section',
        params: { section: DASHBOARD_DEFAULT_SECTION },
      })
    }
  },
  component: Dashboard,
})
