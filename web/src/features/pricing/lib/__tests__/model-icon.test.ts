import { describe, expect, it } from 'vitest'

import { getPricingModelIcon } from '../catalog-model'

describe('pricing model icons', () => {
  it('keeps configured model variants and vendor icons ahead of inference', () => {
    const model = { model_name: 'gpt-6.3-astra', vendor_icon: 'Sub2API' }
    expect(
      getPricingModelIcon({ ...model, icon: 'Claude.Avatar.size=20' })
    ).toBe('Claude.Avatar.size=20')
    expect(getPricingModelIcon(model)).toBe('Sub2API')
    expect(getPricingModelIcon({ ...model, icon: 'RemovedIcon' })).toBe(
      'Sub2API'
    )
  })

  it.each([
    ['gpt-6.3-astra', 'OpenAI.Color'],
    ['Claude-Opus-5-5', 'Claude.Color'],
    ['google/gemini-3-flash', 'Gemini.Color'],
    ['@cf/deepseek-ai/deepseek-math-7b-base', 'DeepSeek.Color'],
    ['Qwen3.5-Plus', 'Qwen.Color'],
    ['MiniMax-M2.7-highspeed', 'Minimax.Color'],
    ['glm-5.3', 'Zhipu.Color'],
    ['kimi-k2.5', 'Moonshot.Color'],
    ['grok-4-fast', 'Grok.Color'],
  ])('identifies %s when no usable icon is configured', (name, icon) => {
    expect(getPricingModelIcon({ model_name: name })).toBe(icon)
    expect(
      getPricingModelIcon({
        model_name: name,
        icon: ' ',
        vendor_icon: 'RemovedIcon',
      })
    ).toBe(icon)
  })

  it('keeps the existing fallback for unknown models', () => {
    expect(getPricingModelIcon({ model_name: 'custom-42' })).toBeUndefined()
  })
})
