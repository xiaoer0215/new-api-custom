import { toIntlLocale } from '@/i18n/languages'

export type AIHelperImportTarget = 'claude_code' | 'codex' | 'gemini_cli'

export function normalizeBaseUrl(value: string): string {
  let raw = String(value || '').trim()
  if (raw.startsWith('//')) raw = `https:${raw}`
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`
  return raw.replace(/\/+$/, '')
}

export function buildAIHelperURL(
  tool: AIHelperImportTarget,
  name: string,
  endpoint: string,
  apiKey: string,
  model: string,
  language?: string,
): string {
  const params = new URLSearchParams({
    resource: 'provider',
    tool,
    name,
    siteUrl: window.location.origin,
    endpoint: normalizeBaseUrl(endpoint),
    apiKey,
    model,
  })
  const locale = toIntlLocale(language)
  if (locale) params.set('locale', locale)
  return `ai-helper://v1/import?${params.toString()}`
}
