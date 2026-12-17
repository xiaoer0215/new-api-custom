/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { afterEach, expect, it } from 'vitest'

import { applyFaviconToDom } from '../dom-utils'

afterEach(() => {
  document
    .querySelectorAll('link[rel~="icon"]')
    .forEach((link) => link.remove())
})

it('uses the configured upload and changes the version when the icon changes', () => {
  const old = document.createElement('link')
  old.rel = 'shortcut icon'
  old.href = '/old.ico'
  old.type = 'image/x-icon'
  document.head.appendChild(old)

  applyFaviconToDom('/uploads/favicon/favicon.png?v=1')
  let icons = document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')
  expect(icons).toHaveLength(1)
  const first = icons[0]
  expect(new URL(first.href).pathname).toBe('/uploads/favicon/favicon.png')
  expect(new URL(first.href).searchParams.get('v')).toBe('1')
  expect(first.type).toBe('')

  applyFaviconToDom('/uploads/favicon/favicon.png?v=1')
  expect(document.querySelector('link[rel~="icon"]')).toBe(first)

  applyFaviconToDom('/uploads/favicon/favicon.png?v=2')
  icons = document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')
  expect(icons).toHaveLength(1)
  expect(new URL(icons[0].href).searchParams.get('v')).toBe('2')
})

it('resolves a localized upload path at the site root', () => {
  applyFaviconToDom(' /zh/uploads/favicon/site.png ')
  expect(
    document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href
  ).toBe(new URL('/uploads/favicon/site.png', window.location.origin).href)
})
