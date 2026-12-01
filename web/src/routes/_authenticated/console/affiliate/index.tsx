import { createFileRoute } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const AffiliatePage = lazyFeatureComponent(
  () => import('@/features/affiliate'),
  'AffiliatePage'
)

export const Route = createFileRoute('/_authenticated/console/affiliate/')({
  component: ConsoleAffiliatePage,
})

function ConsoleAffiliatePage() {
  return <AffiliatePage basePath='/console/affiliate' />
}
