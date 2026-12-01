import type { LocationRewrite } from '@tanstack/react-router'

import {
  getDefaultUrlLanguage,
  localizeHref,
  parseLocalizedPath,
} from './localized-urls'
import { readLanguagePreference } from './preference'

declare module '@tanstack/react-router' {
  interface HistoryState {
    interfaceLanguage?: string
  }
}

let defaultLanguage = 'en'
let navigationLanguage: string | null = null

export function configureLanguageRouting(
  status: Record<string, unknown>,
  language: string
): void {
  defaultLanguage = getDefaultUrlLanguage(status)
  navigationLanguage = language
}

export function localizedNavigationHref(
  href: string,
  language?: string
): string {
  const explicit =
    typeof window === 'undefined'
      ? null
      : parseLocalizedPath(window.location.pathname).language
  return localizeHref(
    href,
    language ||
      navigationLanguage ||
      explicit ||
      readLanguagePreference() ||
      defaultLanguage,
    defaultLanguage
  )
}

export const languageRewrite: LocationRewrite = {
  input: ({ url }) => {
    url.pathname = parseLocalizedPath(url.pathname).pathname
    return url
  },
  output: ({ url }) => {
    const explicit = parseLocalizedPath(url.pathname).language
    if (!explicit) url.pathname = localizedNavigationHref(url.pathname)
    return url
  },
}
