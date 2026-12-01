import { afterEach, expect, it } from 'vitest'

import { getWebRegionRedirect, safeRegionReturnTo } from '../web-region'

afterEach(() =>
  document.querySelector('meta[name="web-region-restricted"]')?.remove()
)

it('gates client navigation only when the server returned a restricted app shell', () => {
  expect(getWebRegionRedirect('/pricing')).toBeNull()
  const meta = document.createElement('meta')
  meta.name = 'web-region-restricted'
  meta.content = 'true'
  document.head.append(meta)
  expect(getWebRegionRedirect('/zh/pricing?view=table')).toBe(
    '/zh/pricing?view=table'
  )
  expect(getWebRegionRedirect('/region-blocked?returnTo=/pricing')).toBeNull()
  expect(getWebRegionRedirect('/ja/region-blocked')).toBeNull()
})

it.each([
  'https://example.test',
  '//example.test',
  '/\\example.test',
  '/region-blocked',
  '/zh/region-blocked',
  undefined,
])('keeps the retry destination on-site for %s', (value) => {
  expect(safeRegionReturnTo(value)).toBe('/')
})
