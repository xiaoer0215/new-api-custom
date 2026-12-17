import { createFileRoute, redirect } from '@tanstack/react-router'

import { inboxSearch } from '@/features/site-message/search'
import { lazyFeatureComponent } from '@/lib/lazy-route'

const SiteMessageDetailPage = lazyFeatureComponent(
  () => import('@/features/site-message'),
  'SiteMessageDetailPage'
)

export const Route = createFileRoute(
  '/_authenticated/console/site_message/$id'
)({
  validateSearch: inboxSearch,
  beforeLoad: ({ params }) => {
    if (!params.id) {
      throw redirect({ to: '/console/site_message' })
    }
  },
  component: SiteMessageDetailRoute,
})

function SiteMessageDetailRoute() {
  const { id } = Route.useParams()
  return <SiteMessageDetailPage id={id} />
}
