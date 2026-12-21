import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'

import { formatThroughput } from '@/features/performance-metrics/lib/format'
import { ModelPerfBadge } from '@/features/pricing/components/model-perf-badge'
import {
  formatRateLimit,
  formatTokenVolume,
} from '@/features/pricing/lib/mock-stats'
import { formatTokens } from '@/features/rankings/lib/format'
import { formatQuotaShort } from '@/features/wallet/lib/format'

test('large product quotas and catalog usage use higher units without changing precision', () => {
  expect(formatQuotaShort(500_047_140_000)).toBe('500.0B')
  expect(formatQuotaShort(995)).toBe('995')
  expect(formatTokenVolume(2_000_000_000_000)).toBe('2.0T')
  expect(formatTokenVolume(0)).toBe('0')
  expect(formatRateLimit(1_250_000_000)).toBe('1.3B')
  expect(formatRateLimit(24_000)).toBe('24K')
  expect(formatRateLimit(0)).toBe('—')
})

test('rankings retain extra precision for small totals and promote rounded totals', () => {
  expect(formatTokens(1_200_000)).toBe('1.20M')
  expect(formatTokens(12_000_000_000)).toBe('12.0B')
  expect(formatTokens(999_990_000_000)).toBe('1.0T')
  expect(formatTokens(1_200_000_000_000_000)).toBe('1.20P')
})

test('the catalog badge and performance details keep their distinct throughput labels', () => {
  render(
    <ModelPerfBadge
      perf={{ avg_latency_ms: 1_200, avg_tps: 1_200_000, success_rate: 95 }}
    />
  )
  expect(screen.getByText('1Mt')).toBeInTheDocument()
  expect(screen.getByText('1s')).toBeInTheDocument()
  expect(formatThroughput(1_200_000)).toBe('1.2M t/s')
  expect(formatThroughput(3)).toBe('3.00 t/s')
  expect(formatThroughput(0)).toBe('—')
})
