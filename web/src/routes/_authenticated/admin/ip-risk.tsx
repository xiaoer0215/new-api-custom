import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { parseSidebarModulesAdmin } from '@/features/system-settings/maintenance/config'
import { lazyFeatureComponent } from '@/lib/lazy-route'
import { ROLE } from '@/lib/roles'
import { statusQueryOptions } from '@/lib/status-query'
import { useAuthStore } from '@/stores/auth-store'

const riskSearch = z.object({
  tab: z
    .enum(['overview', 'rules', 'bans', 'events'])
    .optional()
    .catch(undefined),
})

export const Route = createFileRoute('/_authenticated/admin/ip-risk')({
  validateSearch: (search: Record<string, unknown>) => riskSearch.parse(search),
  beforeLoad: async ({ context }) => {
    const status = await context.queryClient.fetchQuery(statusQueryOptions)
    const raw = status?.SidebarModulesAdmin
    const { admin } = parseSidebarModulesAdmin(
      typeof raw === 'string' ? raw : undefined
    )
    if (!admin.enabled || !admin.ip_risk) throw notFound()
    if ((useAuthStore.getState().auth.user?.role ?? 0) < ROLE.ADMIN) {
      throw redirect({ to: '/403' })
    }
  },
  component: lazyFeatureComponent(
    () => import('@/features/ip-risk'),
    'IPRiskPage'
  ),
})
