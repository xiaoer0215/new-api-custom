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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const html = readFileSync(
  resolve(import.meta.dirname, '../../../index.html'),
  'utf8'
)
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  (match) => match[1]
)
const navigationScript =
  scripts.find((script) => script.includes("getEntriesByType('navigation')")) ??
  ''
const brandingScript =
  scripts.find((script) => script.includes('const bootLogo')) ?? ''
const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? ''
const markup =
  html.match(/<div id="app-boot-screen"[\s\S]*?(?=<div id="root")/)?.[0] ?? ''

beforeEach(() => {
  document.body.innerHTML = `<style>${style}</style>${markup}`
  document.documentElement.removeAttribute('data-boot-screen')
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('data-boot-screen')
  localStorage.clear()
  sessionStorage.clear()
})

describe('startup loading visibility', () => {
  it('hides the loading screen until the head script identifies a fresh visit', () => {
    const screen = document.querySelector('#app-boot-screen')
    expect(screen).not.toBeNull()
    if (!screen) return
    expect(getComputedStyle(screen).display).toBe('none')
    expect(html.indexOf(navigationScript)).toBeLessThan(html.indexOf('<body>'))
    expect(navigationScript).not.toBe('')
  })

  it('shows the loading screen for a newly opened website or tab', () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      {
        entryType: 'navigation',
        type: 'navigate',
      } as PerformanceNavigationTiming,
    ])

    new Function(navigationScript)()
    new Function(brandingScript)()

    const screen = document.querySelector('#app-boot-screen')
    expect(screen).not.toBeNull()
    if (!screen) return
    expect(getComputedStyle(screen).display).toBe('grid')
  })

  it.each(['reload', 'back_forward'])(
    'removes the loading screen on %s navigation before branding initialization',
    (type) => {
      vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
        { entryType: 'navigation', type } as PerformanceNavigationTiming,
      ])

      new Function(navigationScript)()
      new Function(brandingScript)()

      expect(document.querySelector('#app-boot-screen')).toBeNull()
    }
  )

  it('shows a fresh tab even when its opener storage was copied', () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      {
        entryType: 'navigation',
        type: 'navigate',
      } as PerformanceNavigationTiming,
    ])
    sessionStorage.setItem('startup-loading-shown', 'true')
    localStorage.setItem('startup-loading-shown', 'true')

    new Function(navigationScript)()

    expect(document.documentElement).toHaveAttribute('data-boot-screen', 'show')
  })

  it('keeps a first visit usable when navigation timing is unavailable', () => {
    vi.spyOn(performance, 'getEntriesByType').mockImplementation(() => {
      throw new Error('Navigation timing is unavailable')
    })

    expect(() => new Function(navigationScript)()).not.toThrow()

    expect(document.documentElement).toHaveAttribute('data-boot-screen', 'show')
  })
})
