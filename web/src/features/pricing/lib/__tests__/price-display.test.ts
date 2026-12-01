import { describe, expect, it } from 'vitest'

import { formatPricingAmount } from '../price-display'

describe('formatPricingAmount', () => {
  it('keeps per-thousand token prices visible without floating-point noise', () => {
    expect(formatPricingAmount(0.000375, 'en-US', true)).toBe('0.000375')
    expect(formatPricingAmount(0.001 * 1.13, 'fr-FR', true)).toBe('0,00113')
    expect(formatPricingAmount(0, 'en-US', true)).toBe('0.00')
  })
  it('always renders exactly two decimal places', () => {
    expect(formatPricingAmount(1, 'en-US')).toBe('1.00')
    expect(formatPricingAmount(0.15, 'en-US')).toBe('0.15')
    expect(formatPricingAmount(1.875, 'en-US')).toBe('1.88')
  })

  it('uses locale-specific decimal separators while keeping two places', () => {
    expect(formatPricingAmount(1.5, 'fr-FR')).toBe('1,50')
  })
})
