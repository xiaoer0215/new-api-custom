import i18next from 'i18next'
import { expect, it } from 'vitest'

import en from '@/i18n/locales/en.json'
import zh from '@/i18n/locales/zh.json'

import { renderAuditContent, renderLegacyTopupContent } from '../format'

it('localizes structured and legacy refunds with compact Credits while preserving the reason', async () => {
  const language = i18next.createInstance()
  await language.init({ lng: 'zh', resources: { zh, en } })
  const other = {
    op: {
      action: 'topup.refund',
      params: {
        trade_no: 'USR1',
        amount: '1.00',
        quota: 10000000,
        reason: 'customer request',
      },
    },
  }
  const legacy =
    'Refund recorded for order USR1: 1.00; 10000000 Credits deducted. customer request'
  const localized = renderAuditContent(other, language.t.bind(language))
  expect(localized).toContain('10M Credits')
  expect(localized).toContain('customer request')
  expect(localized).not.toContain('Refund recorded for order')
  expect(renderLegacyTopupContent(legacy, language.t.bind(language))).toBe(
    localized
  )
  await language.changeLanguage('en')
  expect(renderAuditContent(other, language.t.bind(language))).toContain(
    'refund was recorded for order'
  )
  expect(other.op.params.quota).toBe(10000000)
})
