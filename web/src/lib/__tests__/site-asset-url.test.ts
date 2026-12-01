import { expect, it } from 'vitest'

import { normalizeSiteAssetUrl } from '../site-asset-url'

it('keeps old uploaded images rooted at the site when the page language changes', () => {
  for (const source of [
    'uploads/logo/logo.png?v=1',
    './uploads/logo/logo.png?v=1',
    '/zh/uploads/logo/logo.png?v=1',
  ]) {
    expect(normalizeSiteAssetUrl(source)).toBe('/uploads/logo/logo.png?v=1')
  }
  expect(normalizeSiteAssetUrl('https://cdn.example.com/zh/logo.png')).toBe(
    'https://cdn.example.com/zh/logo.png'
  )
  expect(normalizeSiteAssetUrl('/uploads/new.png')).toBe('/uploads/new.png')
  expect(normalizeSiteAssetUrl('')).toBe('')
})
