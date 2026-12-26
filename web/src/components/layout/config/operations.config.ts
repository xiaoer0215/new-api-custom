import {
  Activity,
  ChartNoAxesCombined,
  Fingerprint,
  Radio,
  RadioTower,
  Server,
} from 'lucide-react'

import { accountPages } from '@/features/operations/account-pages'
import { ROLE } from '@/lib/roles'

import type { NavGroup, SidebarView } from '../types'

export const OPERATIONS_VIEW: SidebarView = {
  id: 'operations',
  pathPattern:
    /^\/(?:channels|console\/channel_monitor|admin\/(?:ops-center|upstream-monitor|account-ops|channel-operations|cost-margin))(\/|$)/,
  parent: { to: '/dashboard/overview', label: 'Back to Dashboard' },
  getNavGroups: (t): NavGroup[] => [
    {
      id: 'operations',
      title: t('Diagnostics & Operations'),
      items: [
        {
          title: t('Operations overview'),
          url: '/admin/ops-center',
          icon: ChartNoAxesCombined,
          requiredRole: ROLE.ADMIN,
        },
        {
          title: t('Accounts and upstreams'),
          defaultOpen: true,
          keepGroupedWhenCollapsed: true,
          items: accountPages.map((p) => ({
            title: t(p.label),
            url: p.to,
            icon: p.icon,
          })),
          icon: Server,
          requiredRole: ROLE.ADMIN,
        },
        {
          title: t('Operations center'),
          defaultOpen: true,
          keepGroupedWhenCollapsed: true,
          items: [
            { title: t('Channels'), url: '/channels', icon: Radio },
            {
              title: t('Channel Monitor'),
              url: '/console/channel_monitor',
              icon: Activity,
            },
            {
              title: t('Chanshui fingerprint audit'),
              url: '/admin/channel-operations',
              icon: Fingerprint,
            },
          ],
          icon: RadioTower,
          requiredRole: ROLE.ADMIN,
        },
      ],
    },
  ],
}
