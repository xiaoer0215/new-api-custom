import { createFileRoute } from '@tanstack/react-router'

import { inboxSearch } from '@/features/site-message/search'
import { lazyFeatureComponent } from '@/lib/lazy-route'

const SiteMessageListPage = lazyFeatureComponent(
  () => import('@/features/site-message'),
  'SiteMessageListPage'
)

export const Route = createFileRoute('/_authenticated/console/site_message/')({
  validateSearch: inboxSearch,
  component: SiteMessageListPage,
})
