export function getDocsUrl(configured: unknown): string {
  const href = typeof configured === 'string' ? configured.trim() : ''
  return !href || /^https:\/\/docs\.newapi\.pro\/?$/.test(href) ? '/docs' : href
}

export function getQuickStartUrl(configured: unknown): string {
  const href = typeof configured === 'string' ? configured.trim() : ''
  if (!href) return '/docs'
  if (href.startsWith('/') && !/^\/[\\/]/.test(href)) return href
  try {
    const url = new URL(href)
    if (url.protocol === 'https:' || url.protocol === 'http:') return href
  } catch {
    // A malformed website setting must not break navigation.
  }
  return '/docs'
}
