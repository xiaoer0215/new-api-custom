import { c as createI18n } from './vendor-i18n-BwfSm6wq.js'
// Host services consumed by the original Sub2API documentation component.
import { r as ref, O as reactive } from './vendor-vue-D_sMkKro.js'

const frame = window.frameElement
const language = frame?.dataset.language === 'zh' ? 'zh' : 'en'
export const i18n = createI18n({
  legacy: false,
  locale: language,
  fallbackLocale: 'en',
})
export const d = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'zh', name: '简体中文', flag: '🇨🇳' },
]
export async function setLanguage(locale) {
  if (!['zhCN', 'zhTW', 'en', 'fr', 'ja', 'ru', 'vi'].includes(locale)) return
  if (!i18n.global.getLocaleMessage(locale).docs) {
    const source = locale.startsWith('zh') ? 'zh' : 'en'
    const response = await fetch(
      new URL('./' + source + '.json', import.meta.url)
    )
    if (!response.ok) throw new Error('Documentation language unavailable')
    const messages = await response.json()
    if (locale === 'zhTW' && !traditional)
      traditional = await (await fetch('./traditional.json')).json()
    const localized = localize(
      { ...messages, nav: { docs: source === 'zh' ? '文档' : 'Docs' } },
      locale
    )
    localized.docs.category.tools = translateHost('Tool integrations', locale)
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
  if (locale === 'zhTW')
    return value.replace(
      /[\p{Script=Han}]+/gu,
      (word) => traditional?.[word] ?? word
    )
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
export async function s(locale) {
  await setLanguage(locale)
  frame?.dispatchEvent(new CustomEvent('docs-language', { detail: locale }))
}
export const settings = reactive({
  publicSettingsLoaded: true,
  apiBaseUrl: '',
  cachedPublicSettings: {},
})
export const auth = reactive({ isAuthenticated: false, isAdmin: false })
export const u = () => settings
export const c = () => auth
export const _ = (component, entries) =>
  Object.assign(component, Object.fromEntries(entries))
export function a3(value) {
  return typeof value === 'string' &&
    /^(https?:\/\/|\/(?!\/)|data:image\/)/i.test(value)
    ? value
    : ''
}
const dark = ref(false)
export function setDark(value) {
  dark.value = value
  document.documentElement.classList.toggle('dark', value)
}
export const a0 = () => ({ isDark: dark })
export const a1 = () => {
  setDark(!dark.value)
  localStorage.setItem('docs-color-mode', dark.value ? 'dark' : 'light')
}
export function A() {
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
