/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useState, type ReactNode } from 'react'

import {
  readCachedStatus,
  statusQueryOptions,
  type StatusData,
} from '@/lib/status-query'
import {
  CONTENT_LAYOUT_VALUES,
  isHexColor,
  THEME_PRESET_VALUES,
  THEME_RADIUS_VALUES,
  type ContentLayout,
  type ThemePreset,
  type ThemeRadius,
} from '@/lib/theme-customization'

export type SiteTheme = {
  mode: 'system' | 'light' | 'dark'
  preset: ThemePreset
  accent: string
  radius: ThemeRadius
  variant: 'sidebar' | 'inset' | 'floating'
  layout: 'default' | 'icon' | 'offcanvas'
  contentLayout: ContentLayout
  dir: 'ltr' | 'rtl'
}

function readSiteTheme(status: StatusData | null): SiteTheme | null {
  const site = status?.site_theme as SiteTheme | undefined
  if (
    !site ||
    !THEME_PRESET_VALUES.has(site.preset) ||
    !isHexColor(site.accent) ||
    !THEME_RADIUS_VALUES.has(site.radius) ||
    !CONTENT_LAYOUT_VALUES.has(site.contentLayout) ||
    !['system', 'light', 'dark'].includes(site.mode) ||
    !['sidebar', 'floating', 'inset'].includes(site.variant) ||
    !['default', 'icon', 'offcanvas'].includes(site.layout) ||
    !['ltr', 'rtl'].includes(site.dir)
  ) {
    return null
  }

  const radius = status?.site_corner_radius as ThemeRadius
  return THEME_RADIUS_VALUES.has(radius) ? { ...site, radius } : site
}

type SiteThemeState = {
  saved: SiteTheme | null
  draft: SiteTheme | null
  setDraft: (value: SiteTheme | null) => void
  patchDraft?: (values: Partial<SiteTheme>) => void
}

const SiteThemeContext = createContext<SiteThemeState>({
  saved: null,
  draft: null,
  setDraft: () => {},
})

export function SiteThemeProvider({ children }: { children: ReactNode }) {
  const { data: saved = null } = useQuery({
    ...statusQueryOptions,
    placeholderData: readCachedStatus,
    select: readSiteTheme,
  })
  const [draft, setDraft] = useState<SiteTheme | null>(null)
  const patchDraft = (values: Partial<SiteTheme>) => {
    setDraft((current) => current && { ...current, ...values })
  }
  return (
    <SiteThemeContext
      value={{
        saved,
        draft,
        setDraft,
        patchDraft: draft ? patchDraft : undefined,
      }}
    >
      {children}
    </SiteThemeContext>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSiteTheme() {
  return useContext(SiteThemeContext)
}
