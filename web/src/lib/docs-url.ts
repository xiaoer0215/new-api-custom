export function getDocsUrl(configured: unknown): string {
  const href = typeof configured === 'string' ? configured.trim() : ''
  return !href || /^https:\/\/docs\.newapi\.pro\/?$/.test(href) ? '/docs' : href
}
