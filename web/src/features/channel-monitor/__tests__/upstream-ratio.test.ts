import { expect, it } from 'vitest'

import { formatUpstreamRatio } from '../format-upstream-ratio'

it('formats a configured upstream ratio without floating point noise', () => {
  expect(formatUpstreamRatio(0.0650000001)).toBe('0.065×')
})

it('shows a dash when an upstream ratio is not configured', () => {
  expect(formatUpstreamRatio(undefined)).toBe('—')
  expect(formatUpstreamRatio(0)).toBe('—')
})
