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
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AuthArtwork } from '../auth-artwork'
import { parseAuthArtworkConfig, svgImageSource } from '../auth-artwork-config'

afterEach(cleanup)

describe('custom artwork display', () => {
  it('changes SVG text with the system language without duplicating legacy overlay text', () => {
    const config = {
      ...parseAuthArtworkConfig(''),
      enabled: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 860"><switch><text systemLanguage="en">Welcome</text><text systemLanguage="ru">Добро пожаловать</text><text>Fallback</text></switch></svg>',
      locales: { en: { title: 'Legacy title', brands: 'Acme' } },
    }
    const view = render(<AuthArtwork configuration={config} language='en' />)
    expect(
      decodeURIComponent(view.container.querySelector('img')?.src || '')
    ).toContain('Welcome')
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.queryByText('Acme')).not.toBeInTheDocument()
    view.rerender(<AuthArtwork configuration={config} language='ru' />)
    const output = decodeURIComponent(
      view.container.querySelector('img')?.src || ''
    )
    expect(output).toContain('Добро пожаловать')
    expect(output).not.toContain('Welcome')
    expect(output).not.toContain('systemLanguage')
    view.rerender(<AuthArtwork configuration={{ ...config, enabled: false }} />)
    expect(view.container.querySelector('img')).toBeNull()
    expect(screen.getByRole('heading')).toBeVisible()
  })

  it('keeps the drift pausable while custom artwork is showing', () => {
    const originalMatchMedia = window.matchMedia
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    })
    const config = {
      ...parseAuthArtworkConfig(''),
      enabled: true,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 960"><text>Art</text></svg>',
    }
    const view = render(<AuthArtwork configuration={config} language='en' />)
    const panel = view.container.querySelector('.auth-art-panel')
    expect(panel).toHaveAttribute('data-motion-paused', 'false')

    const control = screen.getByRole('button', { name: 'Pause motion' })
    expect(control.closest('.auth-art-motion-float')).not.toBeNull()
    fireEvent.click(control)
    expect(panel).toHaveAttribute('data-motion-paused', 'true')

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: originalMatchMedia,
    })
  })
})

describe('svgImageSource animation', () => {
  const animated =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 960"><circle r="2" fill="#fff"><animateMotion dur="6s" repeatCount="indefinite" path="M0 0H100"/></circle><rect width="4" height="4"><animate attributeName="opacity" values="0;1;0" dur="2s" repeatCount="indefinite"/></rect></svg>'

  it('keeps declarative SMIL through sanitising', () => {
    const output = decodeURIComponent(svgImageSource(animated))
    expect(output).toContain('animateMotion')
    expect(output).toContain('attributeName="opacity"')
  })

  it('strips every animation node when frozen', () => {
    const output = decodeURIComponent(
      svgImageSource(animated, 'en', 'en', { freeze: true })
    )
    expect(output).not.toContain('animate')
    expect(output).not.toContain('attributeName')
  })

  it('still rejects script, style and set', () => {
    for (const tag of ['script', 'style', 'set', 'animateColor']) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 960"><${tag} attributeName="x"/></svg>`
      expect(svgImageSource(svg)).toBe('')
    }
  })
})
