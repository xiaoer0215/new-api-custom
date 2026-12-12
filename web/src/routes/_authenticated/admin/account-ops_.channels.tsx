import { createFileRoute, redirect } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute(
  '/_authenticated/admin/account-ops_/channels'
)({
  beforeLoad: () => {
    if ((useAuthStore.getState().auth.user?.role ?? 0) < ROLE.ADMIN) {
      throw redirect({ to: '/403' })
    }
  },
  component: lazyFeatureComponent(
    () => import('@/features/operations/account-overview'),
    'AccountOperations'
  ),
})
