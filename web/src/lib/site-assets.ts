export function resolveSiteAssetUrl(rawUrl: string) {
  const value = rawUrl.trim()
  if (!value) return ''
  if (/^https?:\/\//i.test(value) || value.startsWith('data:')) return value
  if (typeof window === 'undefined') return value
  return new URL(value, window.location.origin).toString()
}
