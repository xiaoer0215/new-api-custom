import { describe, expect, it, vi } from 'vitest'

import {
  loadPolishModelOptions,
  normalizePolishTokenOptions,
} from '../polish-token-options'

describe('mail broadcast polish model selection', () => {
  it('queries by token ID even when the token inherits its account group', async () => {
    const tokens = normalizePolishTokenOptions([
      { id: 2, name: 'inherited', group: '' },
    ])
    const fetchModels = vi.fn(async (_tokenId: number) => ['gpt-6-astra'])
    await loadPolishModelOptions(tokens, '2', fetchModels)
    expect(fetchModels).toHaveBeenCalledExactlyOnceWith(2)
  })

  it('distinguishes tokens in the same group with different model permissions', async () => {
    const tokens = normalizePolishTokenOptions({
      items: [
        { id: 1, name: 'other token', group: 'vip' },
        { id: 2, name: 'vip token', group: 'vip' },
      ],
    })
    const fetchModels = vi.fn(async (tokenId: number) =>
      tokenId === 2 ? ['gpt-6-astra'] : ['gpt-6-sol']
    )

    const result = await loadPolishModelOptions(tokens, '2', fetchModels)

    expect(fetchModels).toHaveBeenCalledExactlyOnceWith(2)
    expect(result.token?.id).toBe(2)
    expect(result.models).toEqual(['gpt-6-astra'])
  })

  it('falls back to the first token when a saved token no longer exists', async () => {
    const tokens = normalizePolishTokenOptions({
      items: [{ id: 3, name: 'current token', group: 'team' }],
    })
    const fetchModels = vi.fn(async (_tokenId: number) => ['gpt-6-sol'])

    const result = await loadPolishModelOptions(tokens, '99', fetchModels)

    expect(fetchModels).toHaveBeenCalledExactlyOnceWith(3)
    expect(result.token?.id).toBe(3)
  })
})
