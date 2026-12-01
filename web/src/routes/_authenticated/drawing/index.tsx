import { createFileRoute } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const Drawing = lazyFeatureComponent(
  () => import('@/features/drawing'),
  'Drawing'
)

export const Route = createFileRoute('/_authenticated/drawing/')({
  component: Drawing,
})
