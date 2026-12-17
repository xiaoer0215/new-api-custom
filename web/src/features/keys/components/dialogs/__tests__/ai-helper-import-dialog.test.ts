import { describe, expect, it } from 'vitest'

import { buildAIHelperURL } from '../ai-helper-import-link'

describe('AI Helper website import link', () => {
  it.each([
    ['zhTW', 'zh-TW'],
    ['zhCN', 'zh-CN'],
    ['ja', 'ja'],
    [undefined, null],
  ])('carries the selected website language %s', (language, expected) => {
    const link = buildAIHelperURL(
      'codex',
      'Test',
      'https://api.example.test',
      'test',
      'model',
      language ?? undefined
    )
    expect(new URL(link).searchParams.get('locale')).toBe(expected)
  })
  it.each(['claude_code', 'codex', 'gemini_cli'] as const)(
    'encodes a complete %s provider import for the desktop confirmation flow',
    (tool) => {
      const raw = buildAIHelperURL(
        tool,
        'Site Codex',
        'https://api.example.test',
        'sk-fixture-with&reserved=chars',
        'model/with spaces'
      )
      const url = new URL(raw)
      expect(url.protocol).toBe('ai-helper:')
      expect(url.hostname).toBe('v1')
      expect(url.pathname).toBe('/import')
      expect(url.searchParams.get('resource')).toBe('provider')
      expect(url.searchParams.get('tool')).toBe(tool)
      expect(url.searchParams.get('siteUrl')).toBe(window.location.origin)
      expect(url.searchParams.get('endpoint')).toBe('https://api.example.test')
      expect(url.searchParams.get('apiKey')).toBe(
        'sk-fixture-with&reserved=chars'
      )
      expect(url.searchParams.get('model')).toBe('model/with spaces')
    }
  )
})
