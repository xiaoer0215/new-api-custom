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
import { describe, expect, it } from 'vitest'

import {
  authArtworkSchema,
  parseAuthArtworkConfig,
  resolveAuthArtwork,
  svgImageSource,
} from '../auth-artwork-config'

describe('auth artwork configuration', () => {
  it('falls back per field and preserves explicit empty text', () => {
    const config = authArtworkSchema.parse({
      version: 1,
      enabled: true,
      showText: true,
      defaultLanguage: 'en',
      svg: '',
      locales: {
        en: { title: 'Default title', footer: 'Default footer' },
        zhTW: { title: '繁體標題', footer: '' },
      },
    })
    expect(resolveAuthArtwork(config, 'zh-TW', (key) => key)).toMatchObject({
      title: '繁體標題',
      footer: '',
    })
    expect(resolveAuthArtwork(config, 'fr', (key) => key).title).toBe(
      'Default title'
    )
  })
  it('uses translated built-in content when disabled or malformed', () => {
    const config = parseAuthArtworkConfig('{broken')
    expect(resolveAuthArtwork(config, 'en', (key) => key).title).toBe(
      'Make room\nfor your next'
    )
    expect(
      resolveAuthArtwork(
        {
          ...config,
          enabled: false,
          locales: { en: { title: 'Do not show' } },
        },
        'en',
        (key) => key
      ).title
    ).toBe('Make room\nfor your next')
  })
  it('prefers shared SVG while retaining legacy language SVG when shared source is empty', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="2"/></svg>'
    const config = {
      ...parseAuthArtworkConfig(''),
      enabled: true,
      svg,
      locales: { en: { svg: svg.replace('r="2"', 'r="3"') } },
    }
    expect(resolveAuthArtwork(config, 'fr', (key) => key).svg).toContain(
      'r="2"'
    )
    expect(
      resolveAuthArtwork({ ...config, svg: '' }, 'fr', (key) => key).svg
    ).toContain('r="3"')
    expect(svgImageSource(svg)).toMatch(/^data:image\/svg\+xml/)
  })
  it('rejects malformed SVG, scripts, event handlers, external resources and unsafe animation targets', () => {
    for (const svg of [
      '<html/>',
      '<svg><path></svg>',
      '<svg><script>alert(1)</script></svg>',
      '<svg onload="alert(1)"/>',
      '<svg><image href="https://example.com/a.png"/></svg>',
      '<svg><animate attributeName="href"/></svg>',
      '<svg><animateTransform attributeName="style" type="scale"/></svg>',
      '<svg><animateMotion href="#other"/></svg>',
      '<svg><animate attributeName="fill" to="url(https://example.test/a)"/></svg>',
    ]) {
      expect(svgImageSource(svg)).toBe('')
      expect(
        authArtworkSchema.safeParse({ ...parseAuthArtworkConfig(''), svg })
          .success
      ).toBe(false)
    }
  })
  it.each([
    ['ru', 'en', 'Russian'],
    ['zhCN', 'en', 'Simplified'],
    ['zh-Hant-HK', 'en', 'Traditional'],
    ['en-US', 'ru', 'English'],
    ['de', 'ru', 'Russian'],
    ['de', 'it', 'Fallback'],
  ])(
    'selects %s with fallback %s independently of browser preferences',
    (language, fallback, expected) => {
      const source =
        '<svg xmlns="http://www.w3.org/2000/svg"><switch transform="translate(5 5)"><g systemLanguage="ru"><switch><text systemLanguage="ru">Russian</text><text>Wrong nested fallback</text></switch></g><text systemLanguage="zh-CN">Simplified</text><text systemLanguage="zh-TW">Traditional</text><text systemLanguage="en">English</text><text>Fallback</text></switch></svg>'
      const output = decodeURIComponent(
        svgImageSource(source, language, fallback).split(',')[1]
      )
      const document = new DOMParser().parseFromString(output, 'image/svg+xml')
      expect(document.documentElement.textContent).toBe(expected)
      expect(document.querySelector('switch')).toBeNull()
      expect(document.querySelector('[systemLanguage]')).toBeNull()
      expect(
        document.querySelector('[transform]')?.getAttribute('transform')
      ).toBe('translate(5 5)')
    }
  )
  it('shows no unmatched branch when neither language nor fallback is available', () => {
    const output = decodeURIComponent(
      svgImageSource(
        '<svg><switch><text systemLanguage="zz">Hidden</text></switch></svg>',
        'fr'
      )
    )
    expect(output).not.toContain('Hidden')
  })
  it('prefers a specific region branch over a preceding generic language branch', () => {
    const source =
      '<svg><switch><text systemLanguage="zh">Generic</text><text systemLanguage="zh-CN">Specific</text><text>Fallback</text></switch></svg>'
    const output = decodeURIComponent(
      svgImageSource(source, 'zh-CN').split(',')[1]
    )
    expect(output).toContain('Specific')
    expect(output).not.toContain('Generic')
  })
})
