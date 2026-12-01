import i18next from 'i18next'
import { expect, it } from 'vitest'

import en from '@/i18n/locales/en.json'
import zh from '@/i18n/locales/zh.json'

import { renderAuditContent, renderLogContent } from '../format'

it('localizes compensation grants and preserves consumption details on language change', async () => {
  const language = i18next.createInstance()
  await language.init({ lng: 'zh', resources: { zh, en } })
  const t = language.t.bind(language)
  const grant = {
    op: { action: 'quota.compensation', params: { quota: 1000000 } },
  }
  expect(renderAuditContent(grant, t)).toContain('1M Credits')
  expect(renderAuditContent(grant, t)).not.toContain('Service compensation')
  const group = {
    op: {
      action: 'group.compensation',
      params: { group: 'bundle', ratio: 0.01 },
    },
  }
  expect(renderAuditContent(group, t)).toContain('0.01')
  expect(renderAuditContent(group, t)).not.toContain('Temporary compensation')
  const consumption = {
    compensation: { group: 'bundle', ratio: 0.01, expires_at: 123 },
  }
  const localized = renderLogContent(consumption, t, 'model detail')
  expect(localized).toContain('model detail')
  expect(localized).not.toContain('Compensation applied')
  await language.changeLanguage('en')
  expect(renderLogContent(consumption, t, 'model detail')).toBe(
    'model detail · Compensation applied: bundle at 0.01×'
  )
  expect(renderAuditContent(group, t)).toBe(
    'Temporary compensation: bundle at 0.01×'
  )
})
