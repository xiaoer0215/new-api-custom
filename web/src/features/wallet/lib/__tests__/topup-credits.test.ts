import { afterEach, expect, it } from 'vitest'

import { useSystemConfigStore } from '@/stores/system-config-store'

import { topupAmountToCredits } from '../payment'

const initialCurrency = useSystemConfigStore.getState().config.currency
afterEach(() =>
  useSystemConfigStore.getState().setConfig({ currency: initialCurrency })
)

it.each(['USD', 'CNY', 'CUSTOM'] as const)(
  'converts face amount and gifts into Credits independently of %s display exchange rates',
  (quotaDisplayType) => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...initialCurrency,
        quotaDisplayType,
        quotaPerUnit: 500000,
        usdExchangeRate: 7,
      },
    })
    expect(topupAmountToCredits(100)).toBe(50_000_000)
    expect(topupAmountToCredits(5)).toBe(2_500_000)
  }
)

it('matches server normalization when top-up presets are configured as token units', () => {
  useSystemConfigStore.getState().setConfig({
    currency: {
      ...initialCurrency,
      quotaDisplayType: 'TOKENS',
      quotaPerUnit: 500000,
    },
  })
  expect(topupAmountToCredits(50_000_000)).toBe(50_000_000)
  expect(topupAmountToCredits(749_999)).toBe(500_000)
  expect(topupAmountToCredits(750_000)).toBe(1_000_000)
})
