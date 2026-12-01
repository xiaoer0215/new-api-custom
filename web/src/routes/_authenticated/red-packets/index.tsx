import { createFileRoute } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const RedPacketsPage = lazyFeatureComponent(
  () => import('@/features/red-packets'),
  'RedPacketsPage'
)

export const Route = createFileRoute('/_authenticated/red-packets/')({
  component: RedPacketsPage,
})
