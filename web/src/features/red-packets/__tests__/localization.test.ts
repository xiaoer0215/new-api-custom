import { describe, expect, it } from 'vitest'

import {
  getLocalizedRedPacketText,
  serializeRedPacketRecipientIds,
} from '../types'

describe('red packet content localization', () => {
  const content = {
    zh: '中文红包',
    'zh-TW': '舊繁體紅包',
    en: 'English red packet',
    fr: 'Ancien paquet rouge',
  }

  it.each(['zh', 'zh-CN', 'zh-TW'])(
    'uses Chinese content for %s',
    (language) => {
      expect(getLocalizedRedPacketText(content, 'Fallback', language)).toBe(
        '中文红包'
      )
    }
  )

  it.each(['en', 'fr', 'ja', 'ru', 'vi'])(
    'uses English content for %s',
    (language) => {
      expect(getLocalizedRedPacketText(content, 'Fallback', language)).toBe(
        'English red packet'
      )
    }
  )

  it('falls back to legacy localized content when both shared languages are absent', () => {
    expect(
      getLocalizedRedPacketText({ fr: 'Paquet historique' }, 'Fallback', 'fr')
    ).toBe('Paquet historique')
  })
})

describe('red packet recipients', () => {
  it('serializes unique user IDs without sending usernames', () => {
    expect(
      serializeRedPacketRecipientIds([
        { id: 12, username: 'alice', display_name: 'Alice' },
        { id: 37, username: 'bob', display_name: 'Bob' },
        { id: 12, username: 'alice', display_name: 'Alice' },
      ])
    ).toBe('12,37')
  })
})
