import { expect, onTestFinished, test } from 'vitest'

import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { formatCompactCount } from '../compact-count'
import { formatQuotaWithCurrency } from '../currency'
import { formatCredits, formatTokens } from '../format'

test.each([
  [0, '0'],
  [12.345, '12.35'],
  [999.99, '999.99'],
  [1_250, '1.25K'],
  [999_994, '999.99K'],
  [999_995, '1M'],
  [999_995_000, '1B'],
  [500_047_140_000 / 365, '1.37B'],
  [500_047_140_000, '500.05B'],
  [-1_200_000_000_000, '-1.2T'],
  [2e15, '2P'],
  [1e18, '1E'],
  [Number.NaN, '-'],
  [Infinity, '-'],
] as const)('compact usage for %s is %s', (value, expected) => {
  expect(formatCredits(value)).toBe(expected)
})

test('handles local decimals and promotes the unit before rounding to 1000', () => {
  const options = { locale: 'fr-FR', maximumFractionDigits: 1 }
  expect(formatCompactCount(999_949_999, options)).toBe('999,9M')
  expect(formatCompactCount(-999_950_000, options)).toBe('-1B')
})

test('log token counts keep their zero placeholder and fixed precision', () => {
  expect(formatTokens(0)).toBe('-')
  expect(formatTokens(234)).toBe('234')
  expect(formatTokens(2_000)).toBe('2.0K')
  expect(formatTokens(12_000_000)).toBe('12.00M')
  expect(formatTokens(1_200_000_000)).toBe('1.20B')
})

test('only abbreviated token quotas use count suffixes, keeping the full amount in billing mode', () => {
  const { config, setConfig } = useSystemConfigStore.getState()
  onTestFinished(() => setConfig(config))
  setConfig({
    currency: {
      ...DEFAULT_CURRENCY_CONFIG,
      quotaDisplayType: 'TOKENS',
      displayInCurrency: false,
    },
  })
  expect(formatQuotaWithCurrency(1_250_000_000)).toBe('1.3B')
  expect(formatQuotaWithCurrency(1_250_000_000, { abbreviate: false })).toBe(
    '1250000000'
  )
  setConfig({
    currency: {
      ...DEFAULT_CURRENCY_CONFIG,
      quotaPerUnit: 500_000,
      quotaDisplayType: 'USD',
      displayInCurrency: true,
    },
  })
  expect(formatQuotaWithCurrency(1_250_000_000, { locale: 'en-US' })).toBe(
    '$2,500'
  )
})
