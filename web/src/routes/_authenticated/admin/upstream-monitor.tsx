import { createFileRoute, redirect } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

const UpstreamMonitor = lazyFeatureComponent(
  () => import('@/features/operations'),
  'UpstreamMonitor'
)

export const Route = createFileRoute('/_authenticated/admin/upstream-monitor')({
  validateSearch: (search: Record<string, unknown>): { section?: string } => ({
    section:
      typeof search.section === 'string' &&
      ['channels', 'groups', 'announcements', 'keys', 'billing'].includes(
        search.section
      )
        ? search.section
        : undefined,
  }),
  beforeLoad: () => {
    if ((useAuthStore.getState().auth.user?.role ?? 0) < ROLE.ADMIN) {
      throw redirect({ to: '/403' })
    }
  },
  component: UpstreamMonitor,
})
