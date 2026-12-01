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
  availableInterfaceLanguage,
  normalizeInterfaceLanguage,
} from './languages'
import { getDefaultUrlLanguage, parseLocalizedPath } from './localized-urls'

const PREFERENCE_EVENT = 'newapi:language-preference'
export const LANGUAGE_SELECTION_EVENT = 'newapi:language-selection'
let memoryPreference: string | null = null

export function readLanguagePreference(): string | null {
  try {
    return window.localStorage.getItem('i18nextLng')
  } catch {
    return memoryPreference
  }
}

export function saveLanguagePreference(language: string): void {
  memoryPreference = normalizeInterfaceLanguage(language)
  try {
    window.localStorage.setItem('i18nextLng', memoryPreference)
  } catch {
    // Keep an in-memory preference when browser storage is unavailable.
  }
  window.dispatchEvent(new Event(PREFERENCE_EVENT))
}

export function subscribeLanguagePreference(listener: () => void): () => void {
  window.addEventListener(PREFERENCE_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(PREFERENCE_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}

export function selectLanguagePreference(language: string): void {
  saveLanguagePreference(language)
  window.dispatchEvent(
    new CustomEvent(LANGUAGE_SELECTION_EVENT, {
      detail: normalizeInterfaceLanguage(language),
    })
  )
}

export function isEnglishHome(
  pathname: string,
  status?: { hide_language_switcher?: unknown } | null
): boolean {
  return (
    (pathname.replace(/\/+$/, '') || '/') === '/' &&
    status?.hide_language_switcher === true
  )
}

export function resolveInterfaceLanguage(
  pathname: string,
  status: Record<string, unknown>,
  preference: string | null,
  _detectedLanguage: string,
  userId?: number | string | null
): string {
  const explicit = parseLocalizedPath(pathname.split(/[?#]/)[0]).language
  return availableInterfaceLanguage(
    explicit || preference || getDefaultUrlLanguage(status),
    status,
    userId,
    getDefaultUrlLanguage(status)
  )
}
