import { createFileRoute } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

export const Route = createFileRoute('/topup-refund-policy')({
  component: lazyFeatureComponent(
    () => import('@/features/legal'),
    'TopupRefundPolicy'
  ),
})
