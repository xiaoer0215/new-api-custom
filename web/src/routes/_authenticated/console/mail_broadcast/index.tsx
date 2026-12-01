import { createFileRoute } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const MailBroadcastPage = lazyFeatureComponent(
  () => import('@/features/mail-broadcast'),
  'MailBroadcastPage'
)

export const Route = createFileRoute('/_authenticated/console/mail_broadcast/')(
  {
    component: MailBroadcastPage,
  }
)
