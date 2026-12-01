import {
  Activity,
  ChartNoAxesColumnIncreasing,
  ClipboardList,
  Crown,
  FileText,
  Gift,
  Image,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Mail,
  MessagesSquare,
  Network,
  PanelsTopLeft,
  ShieldCheck,
  SquareTerminal,
  TicketCheck,
  Settings,
  Wallet,
  Settings2,
  Megaphone,
  Navigation,
  Info,
} from 'lucide-react'

import type { NavGroup, NavItem } from '../types'

const order = {
  overview: ['/dashboard/overview', '/dashboard/models'],
  build: ['/playground', '/drawing', '/keys'],
  monitor: [
    '/usage-logs/common',
    '/usage-logs/audit',
    '/group-monitor',
    '/status-board',
    '/usage-logs/task',
    '/ticket',
    '/console/site_message',
  ],
}
const icons = new Map<string, React.ElementType>([
  ['/dashboard/overview', LayoutDashboard],
  ['/dashboard/models', PanelsTopLeft],
  ['/playground', SquareTerminal],
  ['/drawing', Image],
  ['/keys', KeyRound],
  ['/usage-logs/common', FileText],
  ['/usage-logs/audit', ClipboardList],
  ['/group-monitor', ChartNoAxesColumnIncreasing],
  ['/status-board', Activity],
  ['/usage-logs/task', ListChecks],
  ['/ticket', TicketCheck],
  ['/console/site_message', Mail],
  ['/wallet', Wallet],
  ['/red-packets', Gift],
  ['/console/member_upgrade', Crown],
  ['/affiliate', Network],
  ['/profile', Settings],
  ['/security', ShieldCheck],
  ['/system-settings/site/system-info', Info],
  ['/system-settings/site/notice', Megaphone],
  ['/system-settings/site/header-navigation', Navigation],
])

export function getPageIcon(pathname: string): React.ElementType {
  const page = pathname
    .replace(/^\/(?:en|zh|zh-TW|fr|ja|ru|vi)(?=\/|$)/, '')
    .replace(/\/$/, '')
  return (
    icons.get(page) ??
    (page.startsWith('/system-settings') ? Settings2 : PanelsTopLeft)
  )
}

/** Arrange only permitted items; never reintroduce a route removed by backend configuration. */
export function arrangeSidebarItems(groups: NavGroup[]) {
  const overview: NavItem[] = []
  const build: NavItem[] = []
  const monitor: NavItem[] = []
  const account: NavItem[] = []
  const admin: NavItem[] = []
  for (const group of groups) {
    for (const source of group.items) {
      const url = String(source.url ?? '')
      const icon =
        source.type === 'chat-presets' ? MessagesSquare : icons.get(url)
      const item = icon ? { ...source, icon } : source
      if (group.id === 'admin') admin.push(item)
      else if (order.overview.includes(url)) overview.push(item)
      else if (group.id === 'personal') account.push(item)
      else if (group.id === 'chat' || order.build.includes(url)) {
        build.push(item)
      } else monitor.push(item)
    }
  }
  overview.sort(
    (a, b) =>
      order.overview.indexOf(String(a.url)) -
      order.overview.indexOf(String(b.url))
  )
  build.sort((a, b) => {
    const aIndex =
      a.type === 'chat-presets' ? 0.5 : order.build.indexOf(String(a.url))
    const bIndex =
      b.type === 'chat-presets' ? 0.5 : order.build.indexOf(String(b.url))
    return aIndex - bIndex
  })
  monitor.sort((a, b) => {
    const aIndex = order.monitor.indexOf(String(a.url))
    const bIndex = order.monitor.indexOf(String(b.url))
    return (
      (aIndex < 0 ? order.monitor.length : aIndex) -
      (bIndex < 0 ? order.monitor.length : bIndex)
    )
  })
  return { overview, build, monitor, account, admin }
}
