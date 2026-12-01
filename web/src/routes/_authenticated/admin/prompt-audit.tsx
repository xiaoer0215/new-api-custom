import { createFileRoute, redirect } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

const PromptAudit = lazyFeatureComponent(
  () => import('@/features/security-audit'),
  'PromptAudit'
)
export const Route = createFileRoute('/_authenticated/admin/prompt-audit')({
  beforeLoad: () => {
    if ((useAuthStore.getState().auth.user?.role ?? 0) < ROLE.ADMIN) {
      throw redirect({ to: '/403' })
    }
  },
  component: PromptAudit,
})
