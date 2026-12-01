import { createFileRoute } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const SiteMessageListPage = lazyFeatureComponent(
  () => import('@/features/site-message'),
  'SiteMessageListPage'
)

export const Route = createFileRoute('/_authenticated/console/site_message/')({
  component: SiteMessageListPage,
})
