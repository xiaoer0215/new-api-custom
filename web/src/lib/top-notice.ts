export type TopNoticeType = 'info' | 'notice' | 'warning'

export type TopNoticeItem = {
  id?: number
  content: string
  contentEn?: string
  contentZh?: string
  startAt: string
  endAt?: string
  type?: TopNoticeType
  routes?: string[]
}

export const TOP_NOTICE_ROUTE_OPTIONS = [
  { value: '/', labelKey: 'Home' },
  { value: '/dashboard/overview', labelKey: 'Overview' },
  { value: '/dashboard/models', labelKey: 'Data Board' },
  { value: '/affiliate', labelKey: 'Referral Plan' },
  { value: '/keys', labelKey: 'API Keys' },
  { value: '/usage-logs/common', labelKey: 'Usage Logs' },
  { value: '/group-monitor', labelKey: 'Group Monitor' },
  { value: '/status-board', labelKey: 'Status Board' },
  { value: '/wallet', labelKey: 'Wallet' },
  { value: '/member-upgrade', labelKey: 'Member Upgrade' },
  { value: '/profile', labelKey: 'Profile' },
  { value: '/pricing', labelKey: 'Pricing' },
] as const

export const DEFAULT_TOP_NOTICE_ROUTES = TOP_NOTICE_ROUTE_OPTIONS.map(
  (item) => item.value
)

export const TOP_NOTICE_ALL_ROUTES_VALUE = '__all_top_notice_routes__'
const topNoticeRouteValues = new Set<string>(DEFAULT_TOP_NOTICE_ROUTES)

export function buildTopNoticeRoutePickerSelection(routes: string[]) {
  const containsEveryRoute = DEFAULT_TOP_NOTICE_ROUTES.every((route) =>
    routes.includes(route)
  )
  return containsEveryRoute ? [TOP_NOTICE_ALL_ROUTES_VALUE, ...routes] : routes
}

export function normalizeTopNoticeRouteSelection(
  currentSelection: string[],
  nextSelection: string[]
) {
  const currentHasAll = currentSelection.includes(TOP_NOTICE_ALL_ROUTES_VALUE)
  const nextHasAll = nextSelection.includes(TOP_NOTICE_ALL_ROUTES_VALUE)
  const selectedRoutes = nextSelection.filter((route) =>
    topNoticeRouteValues.has(route)
  )

  if (nextHasAll) {
    if (
      currentHasAll &&
      selectedRoutes.length < DEFAULT_TOP_NOTICE_ROUTES.length
    ) {
      return selectedRoutes
    }
    return [...DEFAULT_TOP_NOTICE_ROUTES]
  }

  if (
    currentHasAll &&
    selectedRoutes.length === DEFAULT_TOP_NOTICE_ROUTES.length
  ) {
    return []
  }

  return selectedRoutes
}

export function getTopNoticeEndAtPreset(startAt: string, days: number) {
  const startDate = new Date(startAt)
  if (
    Number.isNaN(startDate.getTime()) ||
    !Number.isInteger(days) ||
    days <= 0
  ) {
    return ''
  }

  const endDate = new Date(startDate)
  endDate.setDate(endDate.getDate() + days)
  return endDate.toISOString()
}

export const TOP_NOTICE_TYPES = [
  { value: 'info', labelKey: 'Tip' },
  { value: 'notice', labelKey: 'Attention' },
  { value: 'warning', labelKey: 'Warning' },
] as const satisfies Array<{ value: TopNoticeType; labelKey: string }>

function readTrimmedString(item: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = item[key]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed) return trimmed
  }
  return ''
}

export function normalizeTopNoticeItems(raw: unknown): TopNoticeItem[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((value) => {
    if (!value || typeof value !== 'object') return []
    const item = value as Record<string, unknown>
    const content = readTrimmedString(item, ['content'])
    const contentEn = readTrimmedString(item, ['contentEn', 'content_en'])
    const contentZh = readTrimmedString(item, ['contentZh', 'content_zh'])
    const startAt = typeof item.startAt === 'string' ? item.startAt : ''
    if (
      !(content || contentEn || contentZh) ||
      Number.isNaN(new Date(startAt).getTime())
    ) {
      return []
    }
    const routes = Array.isArray(item.routes)
      ? item.routes.filter(
          (route): route is string => typeof route === 'string'
        )
      : [...DEFAULT_TOP_NOTICE_ROUTES]
    const type =
      item.type === 'warning' || item.type === 'notice' ? item.type : 'info'
    return [
      {
        id: typeof item.id === 'number' ? item.id : undefined,
        content: content || contentZh || contentEn,
        contentEn,
        contentZh,
        startAt,
        endAt: typeof item.endAt === 'string' ? item.endAt : undefined,
        type,
        routes:
          routes.length > 0
            ? [...new Set(routes)]
            : [...DEFAULT_TOP_NOTICE_ROUTES],
      },
    ]
  })
}

export function isTopNoticeActive(item: TopNoticeItem, now: Date) {
  const start = new Date(item.startAt).getTime()
  const end = item.endAt
    ? new Date(item.endAt).getTime()
    : Number.POSITIVE_INFINITY
  return (
    !Number.isNaN(start) &&
    start <= now.getTime() &&
    (Number.isNaN(end) || end >= now.getTime())
  )
}

export function matchesTopNoticeRoute(pathname: string, routes?: string[]) {
  const routeList = routes?.length ? routes : DEFAULT_TOP_NOTICE_ROUTES
  return routeList.some((route) =>
    route === '/'
      ? pathname === '/'
      : pathname === route || pathname.startsWith(`${route}/`)
  )
}

export function getTopNoticeLocalizedContent(
  item: TopNoticeItem,
  language: string
) {
  const normalized = language.toLowerCase().replace('_', '-')
  if (normalized.startsWith('zh')) {
    return item.contentZh || item.content || item.contentEn
  }
  return item.contentEn || item.content || item.contentZh
}
