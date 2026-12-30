import { FileSearch, ShieldCheck, ShieldEllipsis } from 'lucide-react'

import { ROLE } from '@/lib/roles'

import type { SidebarView } from '../types'

export const SECURITY_AUDIT_VIEW: SidebarView = {
  id: 'security-audit',
  pathPattern: /^\/admin\/(risk-control|prompt-audit|ip-risk)(\/|$)/,
  parent: { to: '/dashboard/overview', label: 'Back to Dashboard' },
  getNavGroups: (t) => [
    {
      id: 'security-audit',
      title: t('Security audit'),
      items: [
        {
          title: t('Content risk control'),
          url: '/admin/risk-control',
          icon: ShieldCheck,
          requiredRole: ROLE.ADMIN,
        },
        {
          title: t('Prompt audit'),
          url: '/admin/prompt-audit',
          icon: FileSearch,
          requiredRole: ROLE.ADMIN,
        },
        {
          title: t('IP risk control'),
          url: '/admin/ip-risk',
          icon: ShieldEllipsis,
          requiredRole: ROLE.ADMIN,
        },
      ],
    },
  ],
}
