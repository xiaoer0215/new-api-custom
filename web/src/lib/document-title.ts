import { useRouterState } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { DEFAULT_SYSTEM_NAME } from '@/lib/constants'
import { useSystemConfigStore } from '@/stores/system-config-store'

const TITLE_CHANGE_EVENT = 'newapi:system-title-source-changed'

const EXACT_ROUTE_TITLES: Record<string, string> = {
  '/': 'Home',
  '/about': 'About',
  '/status': 'System Status',
  '/pricing': 'Model catalog',
  '/region-blocked': 'Unavailable',
  '/rankings': 'Rankings',
  '/setup': 'Setup',
  '/privacy-policy': 'Privacy Policy',
  '/topup-refund-policy': 'Top-up and Refund Policy',
  '/user-agreement': 'User Agreement',
  '/sign-in': 'Sign In',
  '/sign-up': 'Sign Up',
  '/register': 'Sign Up',
  '/forgot-password': 'Forgot Password',
  '/reset': 'Reset Password',
  '/otp': 'Two-factor authentication',
  '/playground': 'Playground',
  '/chat2link': 'Chat',
  '/drawing': 'AI Drawing',
  '/keys': 'API Keys',
  '/group-monitor': 'Group Monitor',
  '/status-board': 'Status Board',
  '/status-board/history': 'Incidents',
  '/group-quality': 'Group quality',
  '/ticket': 'Support Tickets',
  '/wallet': 'Wallet',
  '/dashboard': 'Dashboard',
  '/red-packets': 'Red Packets',
  '/affiliate': 'Referral Plan',
  '/profile': 'Settings',
  '/security': 'Security & Access',
  '/channels': 'Channels',
  '/admin/cost-margin': 'Cost and margin',
  '/admin/ip-risk': 'IP risk control',
  '/users': 'Users',
  '/redemption-codes': 'Redemption Codes',
  '/subscriptions': 'Subscriptions',
  '/subscriptions/create': 'Subscriptions',
  '/system-info': 'System Info',
  '/task-plugins': 'Task Plugins',
  '/member-upgrade': 'Member Upgrade',
  '/system-settings': 'System Settings',
  '/console/channel_monitor': 'Channel Monitor',
  '/console/mail_broadcast': 'Mail Broadcast',
  '/console/member_upgrade': 'PRO membership',
  '/console/site_message': 'Platform Messages',
}

const DASHBOARD_TITLES: Record<string, string> = {
  overview: 'Overview',
  models: 'Model Call Analytics',
  flow: 'Flow',
  users: 'User Analytics',
}

const USAGE_LOG_TITLES: Record<string, string> = {
  common: 'Common Logs',
  drawing: 'Drawing Logs',
  task: 'Task Logs',
}

const MODEL_TITLES: Record<string, string> = {
  metadata: 'Metadata',
  deployments: 'Deployments',
}

const SYSTEM_SETTING_TITLES: Record<string, string> = {
  site: 'Site Settings',
  auth: 'Authentication Settings',
  billing: 'Billing Settings',
  content: 'Content Settings',
  models: 'Model Settings',
  operations: 'Operations Settings',
  security: 'Security Settings',
}

function normalizePath(pathname: string) {
  // Router locations are authoritative, but normalize URL decorations so
  // aliases such as `/status-board/history/` resolve to the same title.
  const path = pathname.split(/[?#]/, 1)[0].replace(/\/+$/, '')
  return path || '/'
}

export function resolvePageTitleKey(pathname: string) {
  const path = normalizePath(pathname)
  if (EXACT_ROUTE_TITLES[path]) return EXACT_ROUTE_TITLES[path]

  const dashboardMatch = path.match(/^\/dashboard\/([^/]+)/)
  if (dashboardMatch) return DASHBOARD_TITLES[dashboardMatch[1]] || 'Dashboard'

  const usageLogsMatch = path.match(/^\/usage-logs\/([^/]+)/)
  if (usageLogsMatch) {
    return usageLogsMatch[1] === 'audit'
      ? 'Audit Logs'
      : USAGE_LOG_TITLES[usageLogsMatch[1]] || 'Usage Logs'
  }

  const modelsMatch = path.match(/^\/models\/([^/]+)/)
  if (modelsMatch) return MODEL_TITLES[modelsMatch[1]] || 'Models'

  const systemSettingsMatch = path.match(/^\/system-settings\/([^/]+)/)
  if (systemSettingsMatch) {
    return SYSTEM_SETTING_TITLES[systemSettingsMatch[1]] || 'System Settings'
  }

  if (path.startsWith('/affiliate/')) return 'Referral Plan'
  if (path.startsWith('/console/affiliate')) return 'Referral Plan'
  if (path.startsWith('/console/token')) return 'API Keys'
  if (path.startsWith('/console/channel_monitor/')) return 'Channel Monitor'
  if (path.startsWith('/console/site_message/')) return 'Platform Messages'
  if (path.startsWith('/pricing/')) return 'Model Pricing'
  if (path.startsWith('/ticket/')) return 'Ticket Details'
  if (path.startsWith('/chat/')) return 'Chat'
  if (path.startsWith('/errors/')) return 'Error'
  if (path === '/401') return '401 Unauthorized'
  if (path === '/403') return '403 Forbidden'
  if (path === '/404') return '404 Not Found'
  if (path === '/500') return '500 Internal Server Error'
  if (path === '/503') return '503 Service Unavailable'

  return ''
}

function setMetaContent(selector: string, content: string) {
  let meta = document.querySelector(selector) as HTMLMetaElement | null
  if (!meta) {
    meta = document.createElement('meta')
    if (selector.includes('property=')) {
      meta.setAttribute(
        'property',
        selector.match(/property="([^"]+)"/)?.[1] || ''
      )
    } else {
      meta.setAttribute('name', selector.match(/name="([^"]+)"/)?.[1] || '')
    }
    document.head.appendChild(meta)
  }
  meta.setAttribute('content', content)
}

export function getResolvedDocumentTitle(
  pageTitle: string,
  systemName: string,
  systemSubtitle = ''
) {
  const siteName = systemName.trim() || DEFAULT_SYSTEM_NAME
  const title = pageTitle.trim()
  return [title, siteName, systemSubtitle.trim()].filter(Boolean).join(' - ')
}

export function useLocalizedDocumentTitle() {
  const { t, i18n } = useTranslation()
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const config = useSystemConfigStore((state) => state.config)
  const systemName = config.systemName

  useEffect(() => {
    const apply = () => {
      // Use the committed router pathname. Reading window.location first can
      // observe the previous URL during a client-side navigation transition.
      const pageTitleKey = resolvePageTitleKey(pathname)
      const isBrandedHome =
        normalizePath(pathname) === '/' &&
        Boolean(config.systemSubtitle?.trim())
      const title = getResolvedDocumentTitle(
        pageTitleKey && !isBrandedHome ? t(pageTitleKey) : '',
        systemName,
        isBrandedHome ? config.systemSubtitle : ''
      )
      const description =
        config.seoDescription?.trim() ||
        config.systemDescription?.trim() ||
        'Unified AI API gateway and admin dashboard.'
      setMetaContent('meta[name="description"]', description)
      setMetaContent('meta[name="keywords"]', config.seoKeywords?.trim() || '')
      setMetaContent('meta[property="og:description"]', description)
      setMetaContent('meta[name="twitter:description"]', description)
      document.title = title
      setMetaContent('meta[name="title"]', title)
      setMetaContent('meta[property="og:title"]', title)
      setMetaContent('meta[name="twitter:title"]', title)
    }

    apply()
    window.addEventListener(TITLE_CHANGE_EVENT, apply)
    return () => window.removeEventListener(TITLE_CHANGE_EVENT, apply)
  }, [
    pathname,
    systemName,
    config.systemSubtitle,
    config.systemDescription,
    config.seoDescription,
    config.seoKeywords,
    i18n.language,
    t,
  ])
}

export function notifySystemTitleSourceChanged() {
  window.dispatchEvent(new Event(TITLE_CHANGE_EVENT))
}
