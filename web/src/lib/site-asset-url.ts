import { parseLocalizedPath } from '@/i18n/localized-urls'

// Uploaded assets belong to the site, independently of the current page language.
export function normalizeSiteAssetUrl(value: string): string {
  const source = value.trim()
  if (!source || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(source)) return source
  const rooted = `/${source.replace(/^(?:\.\.?\/)+/, '').replace(/^\/+/, '')}`
  return parseLocalizedPath(rooted).pathname
}
