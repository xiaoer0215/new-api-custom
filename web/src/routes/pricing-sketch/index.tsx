import { createFileRoute, redirect } from '@tanstack/react-router'

import { PricingSketchPage } from '@/features/pricing/pricing-sketch-page'
import { getModuleAccessForGuard } from '@/lib/nav-modules'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute('/pricing-sketch/')({
  beforeLoad: async ({ context, location }) => {
    const access = await getModuleAccessForGuard(context.queryClient, 'pricing')
    if (!access.enabled) throw redirect({ to: '/' })
    if (access.requireAuth && !useAuthStore.getState().auth.user) {
      throw redirect({ to: '/sign-in', search: { redirect: location.href } })
    }
  },
  component: PricingSketchPage,
})
