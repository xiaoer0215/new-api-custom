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
export const INTERFACE_LANGUAGE_OPTIONS = [
  { code: 'zhCN', label: '简体中文' },
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'ru', label: 'Русский' },
  { code: 'ja', label: '日本語' },
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'zhTW', label: '繁體中文' },
] as const

export type InterfaceLanguageCode =
  (typeof INTERFACE_LANGUAGE_OPTIONS)[number]['code']

export function normalizeInterfaceLanguage(value?: string | null): string {
  if (!value) return 'en'

  let normalized = value.trim().replaceAll('_', '-').toLowerCase()
  if (
    normalized === 'zh-tw' ||
    normalized === 'zh-hk' ||
    normalized === 'zh-mo' ||
    normalized === 'zhtw' ||
    normalized.startsWith('zh-hant')
  ) {
    normalized = 'zhTW'
  }
  if (
    normalized === 'zh' ||
    normalized === 'zh-cn' ||
    normalized === 'zh-hans' ||
    normalized === 'zhcn' ||
    normalized.startsWith('zh-hans')
  ) {
    normalized = 'zhCN'
  }

  return INTERFACE_LANGUAGE_OPTIONS.some((lang) => lang.code === normalized)
    ? normalized
    : 'en'
}

export function isSimplifiedChineseHiddenByStatus(
  status?: Record<string, unknown> | null
): boolean {
  return Boolean(status?.hide_simplified_chinese_language)
}

export function getHiddenInterfaceLanguageCodes(
  status?: Record<string, unknown> | null,
  userId?: number | string | null
): string[] {
  const hidden = new Set<string>()
  if (isSimplifiedChineseHiddenByStatus(status)) hidden.add('zhCN')

  const start = Number(status?.hide_language_from_user_id || 0)
  const uid = Number(userId || 0)
  // Guests inherit the configured restriction; signing out must not bypass it.
  if (start > 0 && (uid <= 0 || !Number.isFinite(uid) || uid >= start)) {
    for (const code of String(status?.hide_language_option || '').split(',')) {
      if (!code.trim()) continue
      const normalized = normalizeInterfaceLanguage(code)
      if (normalized) hidden.add(normalized)
    }
  }

  return [...hidden]
}

export function isSimplifiedChineseHiddenFromCache(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const raw = window.localStorage.getItem('status')
    if (!raw) return false
    return isSimplifiedChineseHiddenByStatus(
      JSON.parse(raw) as Record<string, unknown>
    )
  } catch {
    return false
  }
}

export function availableInterfaceLanguage(
  code: string,
  status?: Record<string, unknown> | null,
  userId?: number | string | null,
  fallback = 'en'
): string {
  const hidden = getHiddenInterfaceLanguageCodes(status, userId)
  const normalized = normalizeInterfaceLanguage(code)
  const candidates = [
    normalized,
    normalizeInterfaceLanguage(fallback),
    'en',
    ...INTERFACE_LANGUAGE_OPTIONS.map((item) => item.code),
  ]
  return candidates.find((candidate) => !hidden.includes(candidate)) || 'en'
}

export function avoidHiddenSimplifiedChinese(
  code: string,
  status?: Record<string, unknown> | null
): string {
  const normalized = normalizeInterfaceLanguage(code)
  const hidden = status
    ? isSimplifiedChineseHiddenByStatus(status)
    : isSimplifiedChineseHiddenFromCache()
  return hidden && normalized === 'zhCN' ? 'zhTW' : normalized
}

/**
 * Map a browser-detected locale onto the interface language codes this project
 * uses with i18next (`zhCN` / `zhTW`).
 *
 * Browsers report standard BCP-47 tags (`zh-CN`, `zh-TW`, `zh-Hant`, `zh`, ...),
 * but `supportedLngs`/resources use the non-standard camelCase codes, so without
 * this mapping a Chinese browser would never match and fall back to English.
 * Non-Chinese codes are returned unchanged so i18next's own `supportedLngs`
 * matching still applies (e.g. `fr-FR` -> `fr`, `ja` -> `ja`).
 */
export function convertDetectedLanguage(value: string): string {
  const lower = value.trim().replaceAll('_', '-').toLowerCase()
  if (!lower.startsWith('zh')) return value
  if (
    lower === 'zhtw' ||
    lower === 'zh-tw' ||
    lower === 'zh-hk' ||
    lower === 'zh-mo' ||
    lower.startsWith('zh-hant')
  ) {
    return 'zhTW'
  }
  return isSimplifiedChineseHiddenFromCache() ? 'zhTW' : 'zhCN'
}

/**
 * Convert an interface language code (the values i18next uses, such as `zhCN` /
 * `zhTW`) into a valid BCP-47 locale tag that the `Intl.*` APIs accept.
 *
 * `new Intl.NumberFormat('zhCN')` throws `RangeError: Invalid language tag`, so
 * any locale derived from `i18n.language` / `i18n.resolvedLanguage` MUST be run
 * through this before it reaches an `Intl` constructor. Unknown values fall back
 * to `undefined`, which makes `Intl` use the runtime default locale.
 */
export function toIntlLocale(value?: string | null): string | undefined {
  if (!value) return undefined
  switch (value) {
    case 'zhCN':
      return 'zh-CN'
    case 'zhTW':
      return 'zh-TW'
    default:
      break
  }
  try {
    return Intl.getCanonicalLocales(value)[0]
  } catch {
    return undefined
  }
}
