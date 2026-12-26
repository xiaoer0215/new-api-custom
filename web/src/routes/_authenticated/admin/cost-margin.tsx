import { createFileRoute, redirect } from '@tanstack/react-router'

import { marginSearch } from '@/features/operations/cost-margin/search'
import { lazyFeatureComponent } from '@/lib/lazy-route'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

const CostMargin = lazyFeatureComponent(
  () => import('@/features/operations'),
  'CostMargin'
)

export const Route = createFileRoute('/_authenticated/admin/cost-margin')({
  validateSearch: (search: Record<string, unknown>) =>
    marginSearch.parse(search),
  beforeLoad: () => {
    if ((useAuthStore.getState().auth.user?.role ?? 0) < ROLE.ADMIN) {
      throw redirect({ to: '/403' })
    }
  },
  component: CostMargin,
})
