import { createFileRoute, redirect } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const AffiliatePage = lazyFeatureComponent(
  () => import('@/features/affiliate'),
  'AffiliatePage'
)

const AFFILIATE_SECTION_TABS = {
  activity: 'activity',
  leaders: 'leaders',
  users: 'invitees',
  earnings: 'records',
  withdrawals: 'withdrawals',
  settings: 'settings',
  ranking: 'admin-ranking',
} as const

export const Route = createFileRoute(
  '/_authenticated/console/affiliate/$section'
)({
  beforeLoad: ({ params }) => {
    if (!(params.section in AFFILIATE_SECTION_TABS)) {
      throw redirect({ to: '/console/affiliate' })
    }
  },
  component: ConsoleAffiliateSectionPage,
})

function ConsoleAffiliateSectionPage() {
  const { section } = Route.useParams()
  const initialTab =
    AFFILIATE_SECTION_TABS[section as keyof typeof AFFILIATE_SECTION_TABS] ??
    'overview'
  return <AffiliatePage initialTab={initialTab} basePath='/console/affiliate' />
}
