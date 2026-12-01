import { expect, it } from 'vitest'

import en from '@/i18n/locales/en.json'
import fr from '@/i18n/locales/fr.json'
import ja from '@/i18n/locales/ja.json'
import ru from '@/i18n/locales/ru.json'
import vi from '@/i18n/locales/vi.json'
import zhTW from '@/i18n/locales/zh-TW.json'
import zh from '@/i18n/locales/zh.json'

it('resolves audit pages and dynamic labels from the translation namespace', () => {
  const keys = [
    'Security audit',
    'Content risk control',
    'Prompt audit',
    'Audit mode',
    'Node API key',
    'Save audit configuration',
    'Audit events',
    'Full prompt',
    'Block before forwarding',
    'Asynchronous audit',
    'Blocking audit',
    'Personal information',
    'Prompt injection and jailbreak',
    'Audit configuration',
    'Enable all nodes',
    'Preview deletion by filter',
    'Risk level',
    'Harassment',
    'Graphic violence',
  ]
  for (const locale of [en, zh, zhTW, fr, ru, ja, vi]) {
    const values = locale.translation as Record<string, string>
    for (const key of keys) expect(values[key]).toBeTruthy()
  }
  for (const locale of [zh, zhTW]) {
    const values = locale.translation as Record<string, string>
    for (const key of keys) expect(values[key]).not.toBe(key)
  }
  for (const locale of [fr, ru, ja, vi]) {
    const values = locale.translation as Record<string, string>
    for (const key of keys) expect(values[key]).toBeTruthy()
    for (const key of keys) expect(values[key]).not.toBe(key)
  }
})
