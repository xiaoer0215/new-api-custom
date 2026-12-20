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

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const html = readFileSync(
  resolve(import.meta.dirname, '../../../index.html'),
  'utf8'
)
const bootScreenStyle = html.match(/#app-boot-screen\s*\{([^}]+)\}/)?.[1] ?? ''
const bootContentStyle =
  html.match(/\.app-boot-content\s*\{([^}]+)\}/)?.[1] ?? ''
const bootMarkup =
  html.match(/<div id="app-boot-screen"[\s\S]*?(?=<div id="root")/)?.[0] ?? ''
const brandingScript =
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .find((script) => script.includes('const bootLogo')) ?? ''

beforeEach(() => {
  document.body.innerHTML = bootMarkup
  document.documentElement.setAttribute('data-boot-screen', 'show')
  localStorage.clear()
})

afterEach(() => {
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('data-boot-screen')
  localStorage.clear()
})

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

  it('places the bare logo above the thin loading bar and site name', () => {
    const content = document.querySelector('.app-boot-content')
    expect(content).not.toBeNull()
    expect(
      Array.from(content?.children ?? [], (child) => child.className)
    ).toEqual([
      'app-boot-logo',
      'app-boot-progress',
      'app-boot-name',
      'app-boot-status',
    ])
    expect(bootContentStyle).toMatch(/flex-direction:\s*column/)
    const logoStyle = html.match(/\.app-boot-logo\s*\{([^}]+)\}/)?.[1] ?? ''
    expect(logoStyle).not.toMatch(
      /(?:border|border-radius|background|box-shadow)\s*:/
    )
    const progressStyle =
      html.match(/\.app-boot-progress\s*\{([^}]+)\}/)?.[1] ?? ''
    expect(progressStyle).toMatch(/height:\s*3px/)
    expect(document.querySelector('.app-boot-dot')).toBeNull()
  })

  it('keeps a long configured name readable below the bar without HTML injection', () => {
    const name = 'A very long platform name <b>New API</b>'
    localStorage.setItem('status', JSON.stringify({ system_name: name }))

    new Function(brandingScript)()

    const label = document.querySelector('.app-boot-name')
    expect(label?.textContent).toBe(name)
    expect(label?.children).toHaveLength(0)
    const nameStyle = html.match(/\.app-boot-name\s*\{([^}]+)\}/)?.[1] ?? ''
    expect(nameStyle).toMatch(/overflow-wrap:\s*anywhere/)
    expect(nameStyle).not.toMatch(/white-space:\s*nowrap/)
  })

  it('uses the configured browser favicon and falls back when the image fails', () => {
    localStorage.setItem(
      'status',
      JSON.stringify({ favicon: '/site-icon.svg', logo: '/site-logo.svg' })
    )

    new Function(brandingScript)()

    const logo = document.querySelector<HTMLImageElement>('.app-boot-logo')
    if (!logo) throw new Error('Startup logo is missing')
    expect(logo.getAttribute('src')).toBe('/site-icon.svg')
    logo.dispatchEvent(new Event('error'))
    expect(logo.getAttribute('src')).toBe('/favicon.ico')
    logo.dispatchEvent(new Event('error'))
    expect(logo.hidden).toBe(true)
  })
})
