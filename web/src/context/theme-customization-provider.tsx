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
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react'

import {
  DESK_BLUE,
  isHexColor,
  readableAccent,
  readableForeground,
  CONTENT_LAYOUT_VALUES,
  type ContentLayout,
  DEFAULT_THEME_CUSTOMIZATION,
  THEME_PRESET_VALUES,
  THEME_RADIUS_VALUES,
  THEME_SCALE_VALUES,
  type ThemeCustomization,
  type ThemePreset,
  type ThemeRadius,
  type ThemeScale,
} from '@/lib/theme-customization'
import {
  readThemePreference,
  THEME_STORAGE_KEYS,
  writeThemePreference,
} from '@/lib/theme-storage'

import { useSiteTheme } from './site-theme-provider'

function applyAttribute(name: string, value: string | null) {
  if (typeof document === 'undefined') return
  const body = document.body
  if (!body) return
  if (value === null) {
    body.removeAttribute(name)
  } else {
    body.setAttribute(name, value)
  }
}

type ThemeCustomizationContextType = {
  defaults: ThemeCustomization
  customization: ThemeCustomization
  customAccent: string
  setCustomAccent: (value: string) => void
  setPreset: (preset: ThemePreset) => void
  setRadius: (radius: ThemeRadius) => void
  setScale: (scale: ThemeScale) => void
  setContentLayout: (contentLayout: ContentLayout) => void
  resetCustomization: () => void
}

// Fallback used when a consumer renders outside the provider (e.g. an error
// route mounted before providers are ready, or stale HMR boundaries). Keeping
// it permissive prevents the whole tree from crashing — the UI just behaves
// like the defaults until the real provider re-mounts.
const FALLBACK_CONTEXT: ThemeCustomizationContextType = {
  defaults: DEFAULT_THEME_CUSTOMIZATION,
  customization: DEFAULT_THEME_CUSTOMIZATION,
  customAccent: DESK_BLUE,
  setCustomAccent: () => {},
  setPreset: () => {},
  setRadius: () => {},
  setScale: () => {},
  setContentLayout: () => {},
  resetCustomization: () => {},
}

const ThemeCustomizationContext =
  createContext<ThemeCustomizationContextType>(FALLBACK_CONTEXT)

export function ThemeCustomizationProvider(props: {
  siteRadius?: unknown
  children: React.ReactNode
}) {
  const { draft, saved } = useSiteTheme()
  const site = draft ?? saved
  const [localPreset, _setPreset] = useState<ThemePreset>(() =>
    readThemePreference<ThemePreset>(
      THEME_STORAGE_KEYS.preset,
      THEME_PRESET_VALUES,
      DEFAULT_THEME_CUSTOMIZATION.preset
    )
  )
  const [localAccent, _setCustomAccent] = useState<string>(() =>
    readThemePreference<string>(
      THEME_STORAGE_KEYS.accent,
      isHexColor,
      DESK_BLUE
    )
  )
  const [localRadius, _setRadius] = useState<ThemeRadius>(() =>
    readThemePreference<ThemeRadius>(
      THEME_STORAGE_KEYS.radius,
      THEME_RADIUS_VALUES,
      DEFAULT_THEME_CUSTOMIZATION.radius
    )
  )
  const preset = site?.preset ?? localPreset
  const customAccent = site?.accent ?? localAccent
  const radius =
    site?.radius ??
    (THEME_RADIUS_VALUES.has(props.siteRadius as ThemeRadius)
      ? (props.siteRadius as ThemeRadius)
      : localRadius)
  const [scale, _setScale] = useState<ThemeScale>(() =>
    readThemePreference<ThemeScale>(
      THEME_STORAGE_KEYS.scale,
      THEME_SCALE_VALUES,
      DEFAULT_THEME_CUSTOMIZATION.scale
    )
  )
  const [localContentLayout, _setContentLayout] = useState<ContentLayout>(() =>
    readThemePreference<ContentLayout>(
      THEME_STORAGE_KEYS.contentLayout,
      CONTENT_LAYOUT_VALUES,
      DEFAULT_THEME_CUSTOMIZATION.contentLayout
    )
  )

  const contentLayout = site?.contentLayout ?? localContentLayout

  // Keep the first render and subsequent changes in sync before paint.
  useLayoutEffect(() => {
    if (preset === 'custom') {
      document.body.style.setProperty('--selected-accent', customAccent)
      document.body.style.setProperty(
        '--accent-on-light',
        readableAccent(customAccent, 'light')
      )
      document.body.style.setProperty(
        '--accent-on-dark',
        readableAccent(customAccent, 'dark')
      )
      document.body.style.setProperty(
        '--selected-accent-foreground',
        readableForeground(customAccent)
      )
    }
    applyAttribute(
      'data-theme-accent',
      preset === 'custom' ? customAccent : null
    )
    applyAttribute(
      'data-theme-preset',
      preset === DEFAULT_THEME_CUSTOMIZATION.preset ? null : preset
    )
    return () => {
      document.body.style.removeProperty('--selected-accent')
      document.body.style.removeProperty('--accent-on-light')
      document.body.style.removeProperty('--accent-on-dark')
      document.body.style.removeProperty('--selected-accent-foreground')
    }
  }, [preset, customAccent])

  // Ignore retired font preferences so all presets share the same UI font.
  useEffect(() => {
    applyAttribute('data-theme-font', 'system')
    writeThemePreference(THEME_STORAGE_KEYS.font, null)
  }, [])

  useLayoutEffect(() => {
    applyAttribute(
      'data-theme-radius',
      radius === DEFAULT_THEME_CUSTOMIZATION.radius ? null : radius
    )
  }, [radius])

  useLayoutEffect(() => {
    applyAttribute(
      'data-theme-scale',
      scale === DEFAULT_THEME_CUSTOMIZATION.scale ? null : scale
    )
  }, [scale])

  useLayoutEffect(() => {
    applyAttribute('data-theme-content-layout', contentLayout)
  }, [contentLayout])

  const setPreset = useCallback((value: ThemePreset) => {
    _setPreset(value)
    writeThemePreference(
      THEME_STORAGE_KEYS.preset,
      value === DEFAULT_THEME_CUSTOMIZATION.preset ? null : value
    )
  }, [])

  const setCustomAccent = useCallback(
    (value: string) => {
      if (!isHexColor(value)) return
      _setCustomAccent(value)
      writeThemePreference(THEME_STORAGE_KEYS.accent, value)
      setPreset('custom')
    },
    [setPreset]
  )

  const setRadius = useCallback((value: ThemeRadius) => {
    _setRadius(value)
    writeThemePreference(
      THEME_STORAGE_KEYS.radius,
      value === DEFAULT_THEME_CUSTOMIZATION.radius ? null : value
    )
  }, [])

  const setScale = useCallback((value: ThemeScale) => {
    _setScale(value)
    writeThemePreference(
      THEME_STORAGE_KEYS.scale,
      value === DEFAULT_THEME_CUSTOMIZATION.scale ? null : value
    )
  }, [])

  const setContentLayout = useCallback((value: ContentLayout) => {
    _setContentLayout(value)
    writeThemePreference(
      THEME_STORAGE_KEYS.contentLayout,
      value === DEFAULT_THEME_CUSTOMIZATION.contentLayout ? null : value
    )
  }, [])

  const resetCustomization = useCallback(() => {
    _setCustomAccent(DESK_BLUE)
    writeThemePreference(THEME_STORAGE_KEYS.accent, null)
    setPreset(DEFAULT_THEME_CUSTOMIZATION.preset)
    setRadius(DEFAULT_THEME_CUSTOMIZATION.radius)
    setScale(DEFAULT_THEME_CUSTOMIZATION.scale)
    setContentLayout(DEFAULT_THEME_CUSTOMIZATION.contentLayout)
  }, [setPreset, setRadius, setScale, setContentLayout])

  const value = useMemo<ThemeCustomizationContextType>(
    () => ({
      defaults: DEFAULT_THEME_CUSTOMIZATION,
      customization: { preset, radius, scale, contentLayout },
      customAccent,
      setCustomAccent,
      setPreset,
      setRadius,
      setScale,
      setContentLayout,
      resetCustomization,
    }),
    [
      customAccent,
      setCustomAccent,
      preset,
      radius,
      scale,
      contentLayout,
      setPreset,
      setRadius,
      setScale,
      setContentLayout,
      resetCustomization,
    ]
  )

  return (
    <ThemeCustomizationContext.Provider value={value}>
      {props.children}
    </ThemeCustomizationContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useThemeCustomization() {
  return useContext(ThemeCustomizationContext)
}
