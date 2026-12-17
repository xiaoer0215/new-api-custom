// Host services consumed by the original Sub2API documentation component.
import { ref, reactive } from 'vue'
import { createI18n } from 'vue-i18n'

import enCommon from '@/i18n/locales/en/commonPublic'
import enDashboard from '@/i18n/locales/en/dashboard'
import en from '@/i18n/locales/en/docsLazy'
import zhCommon from '@/i18n/locales/zh/commonPublic'
import zhDashboard from '@/i18n/locales/zh/dashboard'
import zh from '@/i18n/locales/zh/docsLazy'

const frame = window.frameElement
const language = frame?.dataset.language === 'zh' ? 'zh' : 'en'
export const i18n = createI18n({
  legacy: false,
  locale: language,
  fallbackLocale: 'en',
})
export async function setLanguage(locale) {
  if (!['zhCN', 'zhTW', 'en', 'fr', 'ja', 'ru', 'vi'].includes(locale)) return
  if (!i18n.global.getLocaleMessage(locale).docs) {
    const source = locale.startsWith('zh') ? 'zh' : 'en'
    const messages =
      source === 'zh'
        ? { ...zh, common: zhCommon.common }
        : { ...en, common: enCommon.common }
    if (locale === 'zhTW' && !traditional) {
      traditional = await (await fetch('./traditional.json')).json()
    }
    const localized = localize(
      {
        ...messages,
        keys: {
          ccsImport: (source === 'zh' ? zhDashboard : enDashboard).keys
            .ccsImport,
        },
        nav: { docs: source === 'zh' ? '文档' : 'Docs' },
      },
      locale
    )
    i18n.global.setLocaleMessage(locale, localized)
  }
  if (frame.dataset.language !== locale) return
  i18n.global.locale.value = locale
  document.documentElement.lang =
    { zhTW: 'zh-TW', zhCN: 'zh-CN' }[locale] ?? locale
}
let traditional
const translations = new Map()
export function localize(value, locale) {
  if (locale === 'en' || locale === 'zhCN') return value
  if (Array.isArray(value)) return value.map((item) => localize(item, locale))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        [
          'examples',
          'id',
          'category',
          'page',
          'href',
          'name',
          'type',
          'path',
          'method',
          'code',
        ].includes(key)
          ? item
          : localize(item, locale),
      ])
    )
  }
  if (typeof value !== 'string') return value
  if (locale === 'zhTW') {
    return value.replaceAll(
      /[\p{Script=Han}]+/gu,
      (word) => traditional?.[word] ?? word
    )
  }
  return translateHost(value, locale)
}
export function translateHost(value, locale) {
  const cacheKey = locale + '\n' + value
  if (!translations.has(cacheKey)) {
    const detail = { locale, text: value }
    frame.dispatchEvent(new CustomEvent('docs-translate', { detail }))
    translations.set(cacheKey, detail.value || value)
  }
  return translations.get(cacheKey)
}
export const settings = reactive({
  publicSettingsLoaded: true,
  showClientDownloads: false,
  apiBaseUrl: '',
  cachedPublicSettings: { model_plaza_enabled: true },
})
export const auth = reactive({ isAuthenticated: false, isAdmin: false })
export const useAppStore = () => settings
export const useAuthStore = () => auth
const dark = ref(false)
export function setDark(value) {
  dark.value = value
  document.documentElement.classList.toggle('dark', value)
}
export const useSiteColorMode = () => ({ isDark: dark })
export const toggleColorMode = () => {
  setDark(!dark.value)
  localStorage.setItem('docs-color-mode', dark.value ? 'dark' : 'light')
}
export function useClipboard() {
  return {
    async copyToClipboard(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        const input = document.createElement('textarea')
        input.value = text
        document.body.append(input)
        input.select()
        try {
          return document.execCommand('copy')
        } finally {
          input.remove()
        }
      }
    },
  }
}
