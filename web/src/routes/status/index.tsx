import { createFileRoute } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const StatusPage = lazyFeatureComponent(
  () => import('@/features/status'),
  'StatusPage'
)

export const Route = createFileRoute('/status/')({
  component: StatusPage,
})
