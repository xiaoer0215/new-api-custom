import { afterEach, beforeAll, describe, expect, it } from 'vitest'

let i18n: (typeof import('../config'))['default']

beforeAll(async () => {
  // Load after test-setup has initialized its empty English resource.
  i18n = (await import('../config')).default
})

const cyberKeys = [
  'Cyber session blocking',
  'Save cyber policy',
  'Enable cyber session blocking',
  'Cyber block duration (seconds)',
  'Cyber user allowlist',
  'When upstream returns cyber_policy, record a zero-charge event and block the same session before forwarding subsequent requests. Session IDs and conversation history are hashed per user and API token.',
  'Blocked sessions receive HTTP 403. Disabling this switch keeps upstream cyber events visible in logs.',
  'Default: 3600 seconds. Allowed range: 1 to 2592000 seconds.',
  'Positive user IDs separated by commas or whitespace. Allowlisted users only generate logs and skip local session blocking; upstream rejection still applies.',
  'Redis shares blocks across instances. Without Redis, blocks are held in bounded local memory and cleared on restart.',
] as const

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('Cyber translations through the production locale loader', () => {
  it.each([
    ['en', 'Cyber session blocking'],
    ['zhCN', 'Cyber 会话屏蔽'],
    ['zhTW', 'Cyber 會話封鎖'],
    ['fr', 'Blocage des sessions Cyber'],
    ['ru', 'Блокировка сеансов Cyber'],
    ['ja', 'Cyber セッションのブロック'],
    ['vi', 'Chặn phiên Cyber'],
  ])('loads all Cyber text when switching to %s', async (language, title) => {
    await i18n.changeLanguage(language)
    expect(i18n.t('Cyber session blocking')).toBe(title)
    for (const key of cyberKeys) {
      const translated = i18n.getResource(language, 'translation', key)
      expect(translated, key).toEqual(expect.any(String))
      expect(translated, key).not.toBe('')
      if (language !== 'en') expect(translated, key).not.toBe(key)
    }
  })
})
