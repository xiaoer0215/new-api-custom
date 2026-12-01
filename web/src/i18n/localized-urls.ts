import { normalizeInterfaceLanguage } from './languages'

const languagePrefixes: Record<string, string> = {
  en: 'en',
  zhCN: 'zh',
  zhTW: 'zh-TW',
  fr: 'fr',
  ru: 'ru',
  ja: 'ja',
  vi: 'vi',
}
const prefixLanguages = Object.fromEntries(
  Object.entries(languagePrefixes).map(([language, prefix]) => [
    prefix.toLowerCase(),
    language,
  ])
)

export function parseLocalizedPath(pathname: string): {
  language: string | null
  pathname: string
} {
  const segment = pathname.split('/')[1] || ''
  const language = prefixLanguages[segment.toLowerCase()] || null
  return {
    language,
    pathname: language ? pathname.slice(segment.length + 1) || '/' : pathname,
  }
}

export function getDefaultUrlLanguage(
  status: Record<string, unknown> = {}
): string {
  if (status.force_language_enabled || status.hide_language_switcher) {
    return normalizeInterfaceLanguage(String(status.forced_language || 'en'))
  }
  return 'en'
}

export function isLocalizedPage(pathname: string): boolean {
  return (
    !/^\/(?:api|v\d+|oauth|uploads|assets|static|\.well-known)(?:\/|$)/i.test(
      pathname
    ) && !/\.[a-z\d]+$/i.test(pathname)
  )
}

export function localizeHref(
  href: string,
  language: string,
  defaultLanguage: string
): string {
  if (!href.startsWith('/') || href.startsWith('//')) return href
  const boundary = href.search(/[?#]/)
  const path = boundary < 0 ? href : href.slice(0, boundary)
  const suffix = boundary < 0 ? '' : href.slice(boundary)
  const pathname = parseLocalizedPath(path).pathname.replace(/^[/\\]+/, '/')
  if (!isLocalizedPage(pathname)) return href
  const normalized = normalizeInterfaceLanguage(language)
  if (normalized === normalizeInterfaceLanguage(defaultLanguage)) {
    return pathname + suffix
  }
  const prefix = languagePrefixes[normalized]
  return '/' + prefix + (pathname === '/' ? '' : pathname) + suffix
}
