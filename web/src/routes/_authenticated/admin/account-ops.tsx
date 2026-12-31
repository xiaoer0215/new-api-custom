import { createFileRoute, redirect } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

const AccountOperations = lazyFeatureComponent(
  () => import('@/features/operations'),
  'AccountOperations'
)

export const Route = createFileRoute('/_authenticated/admin/account-ops')({
  validateSearch: (
    search: Record<string, unknown>
  ): { section?: 'records' | 'alerts' | 'automation' } =>
    search.section === 'records' ||
    search.section === 'alerts' ||
    search.section === 'automation'
      ? { section: search.section }
      : {},
  beforeLoad: ({ search }) => {
    if ((useAuthStore.getState().auth.user?.role ?? 0) < ROLE.ADMIN) {
      throw redirect({ to: '/403' })
    }
    if (search.section === 'records') {
      throw redirect({ to: '/admin/account-ops/records', replace: true })
    }
  },
  component: AccountOperations,
})
