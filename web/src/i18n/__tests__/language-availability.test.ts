import { describe, expect, it } from 'vitest'

import { resolveInterfaceLanguage } from '../preference'

const status = {
  force_language_enabled: true,
  forced_language: 'en',
  hide_language_from_user_id: 10,
  hide_language_option: 'zh-TW,ru',
}

describe('restricted interface languages', () => {
  it('rejects blocked URL and saved language for users in the configured range', () => {
    expect(
      resolveInterfaceLanguage(
        '/zh-TW/wallet#billing',
        status,
        'zhTW',
        'en',
        10
      )
    ).toBe('en')
    expect(resolveInterfaceLanguage('/wallet', status, 'ru', 'en', 11)).toBe(
      'en'
    )
  })

  it('preserves the configured user range for links and preferences', () => {
    expect(
      resolveInterfaceLanguage('/zh-TW/wallet', status, 'en', 'en', 9)
    ).toBe('zhTW')
  })

  it('treats signed-out visitors as inside the configured restriction range', () => {
    for (const userId of [undefined, null, 0]) {
      expect(
        resolveInterfaceLanguage('/zh-TW/pricing', status, 'zhTW', 'en', userId)
      ).toBe('en')
    }
    expect(
      resolveInterfaceLanguage(
        '/ru/pricing',
        { ...status, hide_language_from_user_id: 0 },
        null,
        'en'
      )
    ).toBe('ru')
  })

  it('does not fall back to another blocked language', () => {
    expect(
      resolveInterfaceLanguage(
        '/zh/wallet',
        {
          ...status,
          hide_simplified_chinese_language: true,
          forced_language: 'zhTW',
        },
        null,
        'en',
        10
      )
    ).toBe('en')
  })
})
