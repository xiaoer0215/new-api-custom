import { describe, expect, it } from 'vitest'

import {
  getDefaultUrlLanguage,
  localizeHref,
  parseLocalizedPath,
} from '../localized-urls'

describe('language URLs', () => {
  it('uses the configured default without a prefix and preserves query and tab', () => {
    expect(
      localizeHref('/wallet?source=payment#subscription', 'zhCN', 'en')
    ).toBe('/zh/wallet?source=payment#subscription')
    expect(localizeHref('/ru/wallet#billing', 'en', 'en')).toBe(
      '/wallet#billing'
    )
    expect(localizeHref('/wallet', 'zhCN', 'zhCN')).toBe('/wallet')
    expect(localizeHref('/wallet', 'en', 'zhCN')).toBe('/en/wallet')
    expect(localizeHref('/', 'ru', 'en')).toBe('/ru')
    expect(localizeHref('/zh//pricing?view=list', 'en', 'en')).toBe(
      '/pricing?view=list'
    )
  })

  it('recognizes all supported prefixes and keeps the internal route unchanged', () => {
    for (const [prefix, language] of Object.entries({
      zh: 'zhCN',
      'zh-TW': 'zhTW',
      en: 'en',
      fr: 'fr',
      ru: 'ru',
      ja: 'ja',
      vi: 'vi',
    })) {
      expect(
        parseLocalizedPath('/' + prefix + '/status-board/history')
      ).toEqual({ language, pathname: '/status-board/history' })
    }
    expect(parseLocalizedPath('/zh')).toEqual({
      language: 'zhCN',
      pathname: '/',
    })
    expect(parseLocalizedPath('/channels')).toEqual({
      language: null,
      pathname: '/channels',
    })
    expect(parseLocalizedPath('/unknown/wallet')).toEqual({
      language: null,
      pathname: '/unknown/wallet',
    })
  })

  it('does not rewrite API, OAuth callbacks, files, external URLs or page anchors', () => {
    for (const href of [
      '/api/user/self',
      '/v1/chat/completions',
      '/oauth/github',
      '/uploads/file.png',
      '/static/app.js',
      '/logo.png',
      'https://example.com/wallet',
      '//example.com/wallet',
      'mailto:support@example.com',
      '#billing',
    ]) {
      expect(localizeHref(href, 'zhCN', 'en')).toBe(href)
    }
  })

  it('uses one site-wide default, independent of the visitor browser', () => {
    expect(
      getDefaultUrlLanguage({
        force_language_enabled: true,
        forced_language: 'ru',
      })
    ).toBe('ru')
    expect(
      getDefaultUrlLanguage({
        force_language_enabled: true,
        forced_language: 'zhCN',
      })
    ).toBe('zhCN')
    expect(
      getDefaultUrlLanguage({
        force_language_enabled: false,
        forced_language: 'ru',
      })
    ).toBe('en')
  })
})
