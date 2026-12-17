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
import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'

import { convertDetectedLanguage } from './languages'
import en from './locales/en.json'
import { parseLocalizedPath } from './localized-urls'

type LocaleResource = typeof en
type LocaleModule = { default: LocaleResource }

export const resources = {
  en,
} as const

function normalizeResourceLanguage(language: string) {
  if (
    language === 'zh' ||
    language === 'zh-CN' ||
    language === 'zh-Hans' ||
    language === 'zhCN'
  ) {
    return 'zhCN'
  }
  if (
    language === 'zh-TW' ||
    language === 'zh-HK' ||
    language === 'zh-MO' ||
    language === 'zhTW'
  ) {
    return 'zhTW'
  }
  return language
}

function loadLocale(language: string): Promise<LocaleResource> {
  switch (normalizeResourceLanguage(language)) {
    case 'en':
      return Promise.resolve(en)
    case 'zhCN':
      return import('./locales/zh.json').then(
        (module: LocaleModule) => module.default
      )
    case 'zhTW':
      return import('./locales/zh-TW.json').then(
        (module: LocaleModule) => module.default
      )
    case 'fr':
      return import('./locales/fr.json').then(
        (module: LocaleModule) => module.default
      )
    case 'ru':
      return import('./locales/ru.json').then(
        (module: LocaleModule) => module.default
      )
    case 'ja':
      return import('./locales/ja.json').then(
        (module: LocaleModule) => module.default
      )
    case 'vi':
      return import('./locales/vi.json').then(
        (module: LocaleModule) => module.default
      )
    default:
      return Promise.resolve(en)
  }
}

const lazyLocaleBackend = {
  type: 'backend' as const,
  async read(
    language: string,
    _namespace: string,
    callback: (
      error: Error | null,
      resource?: LocaleResource['translation']
    ) => void
  ) {
    try {
      const resource = await loadLocale(language)
      callback(null, resource.translation)
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)))
    }
  },
}

i18n
  .use(lazyLocaleBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    // Start loading the requested locale before the first route resolves.
    lng:
      typeof window === 'undefined'
        ? undefined
        : (parseLocalizedPath(window.location.pathname).language ?? undefined),
    partialBundledLanguages: true,
    fallbackLng: 'en',
    supportedLngs: [
      'en',
      'zh',
      'zh-CN',
      'zh-Hans',
      'zhCN',
      'fr',
      'ru',
      'ja',
      'vi',
      'zh-TW',
      'zh-HK',
      'zh-MO',
      'zhTW',
    ],
    load: 'currentOnly',
    nsSeparator: false, // Allow literal colons in keys (e.g., URLs, labels)
    debug: import.meta.env.DEV,
    interpolation: {
      escapeValue: false, // not needed for react as it escapes by default
    },
    react: {
      useSuspense: false,
    },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: [], // Only explicit user choices are persisted, never route overrides.
      // Browsers report `zh-CN`/`zh-TW`/`zh`; map them onto our `zhCN`/`zhTW`
      // codes (non-Chinese codes pass through for normal supportedLngs matching).
      convertDetectedLanguage,
    },
  })

export default i18n
