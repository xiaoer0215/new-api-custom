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
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ThemeCustomizationProvider,
  useThemeCustomization,
} from '@/context/theme-customization-provider'
import { ThemeProvider, useTheme } from '@/context/theme-provider'
import { initializeFrontendCache } from '@/lib/frontend-cache'
import {
  DESK_BLUE,
  readableAccent,
  readableForeground,
} from '@/lib/theme-customization'
import { THEME_STORAGE_KEYS } from '@/lib/theme-storage'

const savedPreferences = {
  'newapi:theme:v1:mode': 'dark',
  'newapi:theme:v1:preset': 'rose-garden',
  'newapi:theme:v1:radius': 'none',
  'newapi:theme:v1:content-layout': 'centered',
}

function ThemeControls() {
  const theme = useTheme()
  const customization = useThemeCustomization()

  return (
    <>
      <output aria-label='Theme mode'>{theme.theme}</output>
      <button
        type='button'
        onClick={() => customization.setPreset('desk-blue')}
      >
        Desk blue
      </button>
      <button
        type='button'
        onClick={() => customization.setCustomAccent('#20ace2')}
      >
        Custom accent
      </button>
      <button
        type='button'
        onClick={() => customization.setCustomAccent('invalid')}
      >
        Invalid accent
      </button>
      <button
        type='button'
        onClick={() => customization.setPreset('anthropic')}
      >
        Anthropic preset
      </button>
      <button type='button' onClick={() => customization.setPreset('default')}>
        Default preset
      </button>
      <button
        type='button'
        onClick={() => {
          theme.setTheme('dark')
          customization.setPreset('rose-garden')
          customization.setRadius('none')
          customization.setScale('default')
          customization.setContentLayout('centered')
        }}
      >
        Customize
      </button>
      <button
        type='button'
        onClick={() => {
          theme.resetTheme()
          customization.resetCustomization()
        }}
      >
        Reset
      </button>
    </>
  )
}

function ThemeFixture() {
  return (
    <ThemeProvider>
      <ThemeCustomizationProvider>
        <ThemeControls />
      </ThemeCustomizationProvider>
    </ThemeProvider>
  )
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.trim().split('=')[0]
    document.cookie = `${name}=; path=/; max-age=0`
  }
  document.documentElement.classList.remove('light', 'dark')
  for (const name of document.body.getAttributeNames()) {
    if (name.startsWith('data-theme-')) document.body.removeAttribute(name)
  }
})

describe('theme preference persistence', () => {
  it('retains the exact custom color through reloads and clears its overrides on preset change', async () => {
    const user = userEvent.setup()
    const view = render(<ThemeFixture />)
    await user.click(screen.getByText('Custom accent'))
    expect(document.body.dataset.themePreset).toBe('custom')
    expect(document.body.dataset.themeAccent).toBe('#20ace2')
    expect(document.body.style.getPropertyValue('--selected-accent')).toBe(
      '#20ace2'
    )
    expect(
      document.body.style.getPropertyValue('--selected-accent-foreground')
    ).toBe('#000000')
    document.documentElement.classList.add('dark')
    expect(document.body.style.getPropertyValue('--selected-accent')).toBe(
      '#20ace2'
    )
    document.documentElement.classList.remove('dark')
    await user.click(screen.getByText('Invalid accent'))
    expect(localStorage.getItem(THEME_STORAGE_KEYS.accent)).toBe('#20ace2')
    view.unmount()
    render(<ThemeFixture />)
    expect(document.body.dataset.themePreset).toBe('custom')
    expect(document.body.dataset.themeAccent).toBe('#20ace2')
    await user.click(screen.getByText('Desk blue'))
    expect(document.body.dataset.themePreset).toBe('desk-blue')
    expect(document.body.dataset.themeAccent).toBeUndefined()
    expect(document.body.style.getPropertyValue('--selected-accent')).toBe('')
    await user.click(screen.getByText('Reset'))
    expect(localStorage.getItem(THEME_STORAGE_KEYS.accent)).toBeNull()
    expect(document.body.dataset.themePreset).toBeUndefined()
  })

  it('keeps readable custom accents and corrects invisible text in both modes', () => {
    expect(readableAccent('#205bdc', 'light')).toBe('#205bdc')
    expect(readableAccent('#8eb8ff', 'dark')).toBe('#8eb8ff')
    for (const value of [
      '#ffffff',
      '#fcfdff',
      '#ffff00',
      '#000000',
      '#050407',
      '#1100cc',
    ]) {
      const light = readableAccent(value, 'light')
      const dark = readableAccent(value, 'dark')
      expect(readableForeground(light)).toBe('#ffffff')
      expect(readableForeground(dark)).toBe('#000000')
      expect(readableAccent(light, 'light')).toBe(light)
      expect(readableAccent(dark, 'dark')).toBe(dark)
    }
  })
  it('rejects invalid saved colors and selects a high-contrast foreground', () => {
    localStorage.setItem(THEME_STORAGE_KEYS.accent, 'invalid')
    localStorage.setItem(THEME_STORAGE_KEYS.preset, 'custom')
    render(<ThemeFixture />)
    expect(document.body.dataset.themeAccent).toBe(DESK_BLUE)
    expect(readableForeground('#112233')).toBe('#ffffff')
    expect(readableForeground('#FFFFFF')).toBe('#000000')
    expect(readableForeground('invalid')).toBe(readableForeground(DESK_BLUE))
  })
  it('starts with defaults when only shared legacy theme cookies exist', () => {
    document.cookie = 'theme_preset=ocean-breeze; path=/'
    document.cookie = 'vite-ui-theme=dark; path=/'
    document.cookie = 'theme_font=serif; path=/'
    document.cookie = 'theme_radius=xl; path=/'
    document.cookie = 'theme_scale=lg; path=/'
    document.cookie = 'theme_content_layout=centered; path=/'

    render(<ThemeFixture />)

    expect(screen.getByLabelText('Theme mode')).toHaveTextContent('system')
    expect(document.documentElement).toHaveClass('light')
    expect(document.body).not.toHaveAttribute('data-theme-preset')
    expect(document.body).toHaveAttribute('data-theme-font', 'system')
    expect(document.body).not.toHaveAttribute('data-theme-radius')
    expect(document.body).not.toHaveAttribute('data-theme-scale')
    expect(document.body).toHaveAttribute('data-theme-content-layout', 'full')
  })

  it('restores all customized preferences after remounting without writing cookies', async () => {
    const user = userEvent.setup()
    const first = render(<ThemeFixture />)

    await user.click(screen.getByRole('button', { name: 'Customize' }))
    first.unmount()
    render(<ThemeFixture />)

    expect(screen.getByLabelText('Theme mode')).toHaveTextContent('dark')
    expect(document.documentElement).toHaveClass('dark')
    expect(document.body).toHaveAttribute('data-theme-preset', 'rose-garden')
    expect(document.body).toHaveAttribute('data-theme-font', 'system')
    expect(document.body).toHaveAttribute('data-theme-radius', 'none')
    expect(document.body).not.toHaveAttribute('data-theme-scale')
    expect(document.body).toHaveAttribute(
      'data-theme-content-layout',
      'centered'
    )
    for (const [key, value] of Object.entries(savedPreferences)) {
      expect(localStorage.getItem(key)).toBe(value)
    }
    expect(document.cookie).toBe('')
  })

  it('keeps a reset after remounting even when the legacy ocean cookie remains', async () => {
    for (const [key, value] of Object.entries(savedPreferences)) {
      localStorage.setItem(key, value)
    }
    localStorage.setItem('unrelated-preference', 'keep')
    document.cookie = 'theme_preset=ocean-breeze; path=/'
    const user = userEvent.setup()
    const first = render(<ThemeFixture />)

    await user.click(screen.getByRole('button', { name: 'Reset' }))
    first.unmount()
    render(<ThemeFixture />)

    expect(screen.getByLabelText('Theme mode')).toHaveTextContent('system')
    expect(document.documentElement).toHaveClass('light')
    expect(document.body).not.toHaveAttribute('data-theme-preset')
    expect(document.body).toHaveAttribute('data-theme-font', 'system')
    expect(document.body).not.toHaveAttribute('data-theme-radius')
    expect(document.body).not.toHaveAttribute('data-theme-scale')
    expect(document.body).toHaveAttribute('data-theme-content-layout', 'full')
    for (const key of Object.keys(savedPreferences)) {
      expect(localStorage.getItem(key)).toBeNull()
    }
    expect(localStorage.getItem('unrelated-preference')).toBe('keep')
    expect(document.cookie).toContain('theme_preset=ocean-breeze')
  })

  it.each(['', 'unknown'])(
    'uses defaults when stored preferences are %j',
    (value) => {
      for (const key of Object.keys(savedPreferences)) {
        localStorage.setItem(key, value)
      }

      render(<ThemeFixture />)

      expect(screen.getByLabelText('Theme mode')).toHaveTextContent('system')
      expect(document.body).not.toHaveAttribute('data-theme-preset')
      expect(document.body).toHaveAttribute('data-theme-font', 'system')
      expect(document.body).not.toHaveAttribute('data-theme-radius')
      expect(document.body).not.toHaveAttribute('data-theme-scale')
      expect(document.body).toHaveAttribute('data-theme-content-layout', 'full')
    }
  )

  it('renders defaults when reading local storage fails', () => {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage unavailable', 'SecurityError')
    })

    render(<ThemeFixture />)

    expect(screen.getByLabelText('Theme mode')).toHaveTextContent('system')
    expect(document.body).not.toHaveAttribute('data-theme-preset')
  })

  it('still applies and resets preferences when storage writes fail', async () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError')
    })
    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new DOMException('Storage unavailable', 'SecurityError')
    })
    const user = userEvent.setup()
    render(<ThemeFixture />)

    await user.click(screen.getByRole('button', { name: 'Customize' }))

    expect(screen.getByLabelText('Theme mode')).toHaveTextContent('dark')
    expect(document.body).toHaveAttribute('data-theme-preset', 'rose-garden')

    await user.click(screen.getByRole('button', { name: 'Reset' }))

    expect(screen.getByLabelText('Theme mode')).toHaveTextContent('system')
    expect(document.body).not.toHaveAttribute('data-theme-preset')
  })

  it('preserves saved theme preferences during frontend cache initialization', () => {
    for (const [key, value] of Object.entries(savedPreferences)) {
      localStorage.setItem(key, value)
    }
    localStorage.setItem('stale-ui-cache', 'old')

    initializeFrontendCache()
    initializeFrontendCache()
    render(<ThemeFixture />)

    expect(screen.getByLabelText('Theme mode')).toHaveTextContent('dark')
    expect(document.body).toHaveAttribute('data-theme-preset', 'rose-garden')
    for (const [key, value] of Object.entries(savedPreferences)) {
      expect(localStorage.getItem(key)).toBe(value)
    }
    expect(localStorage.getItem('stale-ui-cache')).toBeNull()
  })
})

describe('fixed interface font', () => {
  it('ignores retired large corners and density while preserving the selected accent', () => {
    localStorage.setItem('newapi:theme:v1:radius', 'xl')
    localStorage.setItem('newapi:theme:v1:scale', 'lg')
    localStorage.setItem('newapi:theme:v1:preset', 'rose-garden')
    render(<ThemeFixture />)
    expect(document.body).not.toHaveAttribute('data-theme-radius')
    expect(document.body).not.toHaveAttribute('data-theme-scale')
    expect(document.body).toHaveAttribute('data-theme-preset', 'rose-garden')
  })
  it.each(['sans', 'serif'])(
    'ignores saved %s font across remounts and preset changes',
    async (font) => {
      localStorage.setItem('newapi:theme:v1:font', font)
      const user = userEvent.setup()
      const first = render(<ThemeFixture />)
      expect(document.body).toHaveAttribute('data-theme-font', 'system')
      expect(localStorage.getItem('newapi:theme:v1:font')).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Anthropic preset' }))
      expect(document.body).toHaveAttribute('data-theme-font', 'system')
      first.unmount()
      render(<ThemeFixture />)
      expect(document.body).toHaveAttribute('data-theme-preset', 'anthropic')
      expect(document.body).toHaveAttribute('data-theme-font', 'system')
    }
  )
})
