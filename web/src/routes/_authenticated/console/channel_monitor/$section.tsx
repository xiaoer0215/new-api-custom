import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { dispatchPages } from '@/features/channel-monitor/section-registry'
import { lazyFeatureComponent } from '@/lib/lazy-route'

const ChannelMonitorPage = lazyFeatureComponent(
  () => import('@/features/channel-monitor'),
  'ChannelMonitorPage'
)

const CHANNEL_MONITOR_SECTION_TABS = {
  stability: 'stability',
  groups: 'groups',
  users: 'users',
  failed: 'failed',
  priority: 'priority',
  diagnostics: 'diagnostics',
  dispatch: 'dispatch',
  history: 'history',
  settings: 'settings',
  code: 'code',
} as const

export const Route = createFileRoute(
  '/_authenticated/console/channel_monitor/$section'
)({
  validateSearch: z.object({
    panel: z.enum(dispatchPages).optional().catch(undefined),
    channelGroup: z.string().max(256).optional().catch(undefined),
    channelState: z
      .enum([
        'all',
        'configured',
        'enabled',
        'manual',
        'auto',
        'blocked',
        'unknown',
      ])
      .optional()
      .catch(undefined),
    channelSearch: z.string().max(256).optional().catch(undefined),
    channelPage: z.coerce.number().int().positive().optional().catch(undefined),
    channelEdit: z.coerce.number().int().positive().optional().catch(undefined),
  }),
  beforeLoad: ({ params }) => {
    if (!(params.section in CHANNEL_MONITOR_SECTION_TABS)) {
      throw redirect({ to: '/console/channel_monitor' })
    }
  },
  component: ChannelMonitorSectionPage,
})

function ChannelMonitorSectionPage() {
  const { section } = Route.useParams()
  const initialTab =
    CHANNEL_MONITOR_SECTION_TABS[
      section as keyof typeof CHANNEL_MONITOR_SECTION_TABS
    ] ?? 'stability'
  return <ChannelMonitorPage initialTab={initialTab} />
}
