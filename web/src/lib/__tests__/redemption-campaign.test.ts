import i18next from 'i18next'
import { expect, test } from 'vitest'

import en from '@/i18n/locales/en.json'
import zh from '@/i18n/locales/zh.json'

import {
  REDEMPTION_ACCOUNT_MESSAGE,
  REDEMPTION_ENVIRONMENT_MESSAGE,
} from '../redemption-campaign'
import { getServerMessage } from '../server-error-message'

test('campaign rejection distinguishes own and associated accounts without disclosing a retry time', async () => {
  await i18next.init({ lng: 'zh', resources: { zh, en } })
  expect(
    getServerMessage({
      message_key: REDEMPTION_ACCOUNT_MESSAGE,
    })
  ).toBe('你已领过这类卡密，当前账号不能重复领取。')
  expect(
    getServerMessage({
      message_key: REDEMPTION_ENVIRONMENT_MESSAGE,
    })
  ).toBe('这类卡密已由关联账号领取，当前账号不能再领。')
  await i18next.changeLanguage('en')
  expect(
    getServerMessage({
      message_key: REDEMPTION_ACCOUNT_MESSAGE,
    })
  ).toBe(
    'You have already claimed this type of code. It is not available for your account.'
  )
})
