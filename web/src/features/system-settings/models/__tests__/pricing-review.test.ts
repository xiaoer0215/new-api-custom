import { describe, expect, it } from 'vitest'

import { reviewRoute, type PricingRoute } from '../pricing-review'

const route: PricingRoute = {
  model: 'shown',
  mapped: 'target',
  channel_id: 1,
  group: 'vip',
  group_ratio: 0.5,
  published: true,
  conflict: false,
}

function inspect(prices: Record<string, unknown>) {
  return reviewRoute(route, {
    routes: [route],
    quota_per_unit: 500000,
    prices: { shown: prices, target: { ModelPrice: 200 } },
  })
}

describe('saved model and group price review', () => {
  it('distinguishes missing prices from explicit zero and conflicts', () => {
    expect(inspect({}).status).toBe('missing')
    expect(inspect({ ModelPrice: 0 }).rows[0].free).toBe(true)
    expect(inspect({ ModelPrice: 1, ModelRatio: 2 }).status).toBe('conflict')
  })
  it('uses the public billing name and converts ratios before applying group prices', () => {
    expect(
      inspect({
        ModelRatio: 2,
        CompletionRatio: 3,
        CacheRatio: 0,
        CreateCacheRatio: 1.25,
      }).rows[0].amounts
    ).toEqual([
      { field: 'p', price: 4, sale: 2 },
      { field: 'c', price: 12, sale: 6 },
      { field: 'cr', price: 0, sale: 0 },
      { field: 'cc', price: 5, sale: 2.5 },
    ])
  })
  it('identifies a missing output lane on its actual tier without requiring optional cache terms', () => {
    const result = inspect({
      'billing_setting.billing_mode': 'tiered_expr',
      'billing_setting.billing_expr':
        'len <= 1000 ? tier("short", p * 1 + c * 2 + cr * 0.1) : tier("long", p * 3)',
    })
    expect(result.rows.map((row) => [row.label, row.missing])).toEqual([
      ['short', []],
      ['long', ['c']],
    ])
  })
})
