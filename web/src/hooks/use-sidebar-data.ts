import { useQuery, useQueryClient } from '@tanstack/react-query'
/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  Activity,
  Box,
  ClipboardCheck,
  CreditCard,
  Crown,
  FileText,
  FlaskConical,
  Gift,
  Key,
  LayoutDashboard,
  ListTodo,
  Mail,
  MessageSquare,
  Share2,
  ServerCog,
  Settings,
  ShieldCheck,
  Ticket,
  Users,
  Wallet,
  Sparkles,
  PlugZap,
  RadioTower,
  Workflow,
} from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import type { SidebarBadges, SidebarData } from '@/components/layout/types'
import { getSiteMessageSummary } from '@/features/site-message/api'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

/**
 * Root navigation groups for the application sidebar.
 *
 * These are shown when the URL does not match any nested sidebar view
 * registered in `layout/lib/sidebar-view-registry.ts`.
 */
export function useSidebarData(badges: SidebarBadges = {}): SidebarData {
  const { t } = useTranslation()
  const showMemberUpgrade = useIsSidebarModuleVisible('/console/member_upgrade')
  const usageLogsVisible = useIsSidebarModuleVisible('/usage-logs/common')
  const currentUser = useAuthStore((state) => state.auth.user)
  const queryClient = useQueryClient()
  const siteMessageSummary = useQuery({
    queryKey: ['site-message', 'summary', currentUser?.id],
    queryFn: getSiteMessageSummary,
    enabled: !!currentUser,
    staleTime: Infinity,
  })
  const unreadMessages = Number(siteMessageSummary.data?.data?.unread || 0)
  // Only refresh inbox pages whose unread count disagrees with the summary.
  const summaryUnread = siteMessageSummary.data?.data?.unread
  useEffect(() => {
    if (!currentUser?.id || summaryUnread === undefined) return
    void queryClient.invalidateQueries(
      {
        queryKey: ['site-message', 'list', currentUser.id],
        predicate: (query) => {
          const data = query.state.data as { unread?: number } | undefined
          return !!data && data.unread !== summaryUnread
        },
      },
      { cancelRefetch: false }
    )
  }, [currentUser?.id, queryClient, summaryUnread])
  const ticketSummary = useQuery({
    queryKey: ['ticket', 'summary', currentUser?.role, currentUser?.id],
    queryFn: async () => {
      const admin = Number(currentUser?.role || 0) >= ROLE.ADMIN
      const res = await api.get(
        admin ? '/api/ticket/admin/summary' : '/api/ticket/self/summary'
      )
      return res.data
    },
    enabled: !!currentUser,
    staleTime: Infinity,
  })
  useEffect(() => {
    const handler = () => {
      void queryClient.invalidateQueries({ queryKey: ['ticket', 'summary'] })
    }
    window.addEventListener('ticket-unread-changed', handler)
    return () => window.removeEventListener('ticket-unread-changed', handler)
  }, [queryClient])
  const unreadTickets = Number(ticketSummary.data?.data?.unread_count || 0)

  return {
    navGroups: [
      {
        id: 'chat',
        title: t('Chat'),
        items: [
          {
            title: t('Playground'),
            url: '/playground',
            icon: FlaskConical,
          },
          {
            title: t('Chat'),
            icon: MessageSquare,
            type: 'chat-presets',
          },
          {
            title: t('AI Drawing'),
            url: '/drawing',
            icon: Sparkles,
          },
        ],
      },
      {
        id: 'general',
        title: t('General'),
        items: [
          {
            title: t('Overview'),
            url: '/dashboard/overview',
            icon: Activity,
          },
          {
            title: t('Dashboard'),
            url: '/dashboard/models',
            icon: LayoutDashboard,
          },
          {
            title: t('API Keys'),
            url: '/keys',
            icon: Key,
          },
          {
            title: usageLogsVisible ? t('Usage Logs') : t('Audit Logs'),
            url: usageLogsVisible ? '/usage-logs/common' : '/usage-logs/audit',
            activeUrls: ['/usage-logs/common', '/usage-logs/audit'],
            icon: FileText,
          },
          {
            title: t('Status Board'),
            url: '/status-board',
            icon: Activity,
            external: true,
          },
          {
            title: t('Group quality'),
            url: '/group-quality',
            icon: ClipboardCheck,
          },
          {
            title: t('Ticket center'),
            url: '/ticket',
            icon: MessageSquare,
            badge: unreadTickets > 0 ? String(unreadTickets) : undefined,
          },
          {
            title: t('Message inbox'),
            url: '/console/site_message',
            icon: Mail,
            badge: unreadMessages > 0 ? String(unreadMessages) : undefined,
          },
          {
            title: t('Task Logs'),
            url: '/usage-logs/task',
            activeUrls: ['/usage-logs/drawing'],
            configUrls: ['/usage-logs/drawing', '/usage-logs/task'],
            icon: ListTodo,
          },
        ],
      },
      {
        id: 'personal',
        title: t('Personal'),
        items: [
          {
            title: t('Wallet'),
            url: '/wallet',
            icon: Wallet,
          },
          {
            title: t('Red Packets'),
            url: '/red-packets',
            icon: Gift,
          },
          ...(showMemberUpgrade
            ? [
                {
                  title: t('PRO membership'),
                  url: '/console/member_upgrade',
                  icon: Crown,
                },
              ]
            : []),
          {
            title: t('Referral Plan'),
            url: '/affiliate',
            icon: Share2,
          },
          {
            title: t('Settings'),
            url: '/profile',
            configUrls: ['/profile', '/security'],
            icon: Settings,
          },
        ],
      },
      {
        id: 'admin',
        title: t('Admin'),
        items: [
          {
            title: t('Security audit'),
            url: '/admin/risk-control',
            activeUrls: [
              '/admin/risk-control',
              '/admin/prompt-audit',
              '/admin/ip-risk',
            ],
            icon: ShieldCheck,
            requiredRole: ROLE.ADMIN,
          },
          {
            title: t('Operations center'),
            url: '/admin/ops-center',
            icon: RadioTower,
            requiredRole: ROLE.ADMIN,
          },
          {
            title: t('Mail Broadcast'),
            url: '/console/mail_broadcast',
            icon: Mail,
          },
          {
            title: t('Models'),
            url: '/models/metadata',
            icon: Box,
          },
          {
            title: t('Users'),
            url: '/users',
            icon: Users,
          },
          {
            title: t('Redemption Codes'),
            url: '/redemption-codes',
            icon: Ticket,
          },
          {
            title: t('Subscriptions'),
            url: '/subscriptions',
            icon: CreditCard,
          },
          {
            title: t('System Info'),
            url: '/system-info',
            icon: ServerCog,
            requiredRole: ROLE.SUPER_ADMIN,
          },
          {
            title: t('Plugins'),
            url: '/task-plugins',
            icon: PlugZap,
            requiredRole: ROLE.SUPER_ADMIN,
          },
          {
            title: t('Request processing'),
            url: '/request-processing',
            icon: Workflow,
            requiredRole: ROLE.SUPER_ADMIN,
          },
          {
            title: t('System Settings'),
            url: '/system-settings/site',
            activeUrls: ['/system-settings'],
            icon: Settings,
            requiredRole: ROLE.SUPER_ADMIN,
            // Model pricing lives in System Settings.
            badge: badges.modelPricing,
          },
        ],
      },
    ],
  }
}
