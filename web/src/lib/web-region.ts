import { parseLocalizedPath } from '@/i18n/localized-urls'

export function safeRegionReturnTo(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\r\n]/.test(value)
  ) {
    return '/'
  }
  const path = value.split(/[?#]/, 1)[0]
  if (parseLocalizedPath(path).pathname === '/region-blocked') return '/'
  return value
}

export function getWebRegionRedirect(href: string): string | null {
  if (
    !document.querySelector(
      'meta[name="web-region-restricted"][content="true"]'
    )
  ) {
    return null
  }
  if (
    parseLocalizedPath(href.split(/[?#]/, 1)[0]).pathname === '/region-blocked'
  ) {
    return null
  }
  return safeRegionReturnTo(href)
}
