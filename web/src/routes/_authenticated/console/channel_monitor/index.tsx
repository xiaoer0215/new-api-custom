import { createFileRoute } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const ChannelMonitorPage = lazyFeatureComponent(
  () => import('@/features/channel-monitor'),
  'ChannelMonitorPage'
)

export const Route = createFileRoute(
  '/_authenticated/console/channel_monitor/'
)({
  component: ChannelMonitorPage,
})
