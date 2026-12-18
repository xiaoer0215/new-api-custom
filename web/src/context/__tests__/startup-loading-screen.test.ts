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
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const html = readFileSync(
  resolve(import.meta.dirname, '../../../index.html'),
  'utf8'
)
const bootScreenStyle = html.match(/#app-boot-screen\s*\{([^}]+)\}/)?.[1] ?? ''
const bootContentStyle =
  html.match(/\.app-boot-content\s*\{([^}]+)\}/)?.[1] ?? ''
const bootMarkup =
  html.match(/<div id="app-boot-screen"[\s\S]*?(?=<div id="root")/)?.[0] ?? ''

describe('startup loading screen', () => {
  it('covers and centers in the browser viewport without a card or controls', () => {
    expect(bootScreenStyle).toMatch(/position:\s*fixed/)
    expect(bootScreenStyle).toMatch(/inset:\s*0/)
    expect(bootScreenStyle).toMatch(/place-items:\s*center/)
    expect(bootContentStyle).not.toMatch(
      /(?:border|border-radius|background|box-shadow)\s*:/
    )
    expect(bootMarkup).toContain('role="status"')
    expect(bootMarkup).not.toMatch(/<button\b/)
  })

  it('uses the browser favicon for the boot logo', () => {
    expect(bootMarkup).toContain('src="/favicon.ico"')
    expect(html).toMatch(/status\.favicon\s*\|\|\s*status\.logo/)
    expect(html).toContain("bootLogo.src = '/favicon.ico'")
  })
})
