import { createFileRoute, redirect } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

const OperationsOverview = lazyFeatureComponent(
  () => import('@/features/operations'),
  'OperationsOverview'
)

export const Route = createFileRoute('/_authenticated/admin/ops-center')({
  beforeLoad: () => {
    if ((useAuthStore.getState().auth.user?.role ?? 0) < ROLE.ADMIN) {
      throw redirect({ to: '/403' })
    }
  },
  component: OperationsOverview,
})
