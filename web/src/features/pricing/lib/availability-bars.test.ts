import { describe, expect, it } from 'vitest'

import { buildAvailabilityBars } from './availability-bars'

describe('buildAvailabilityBars', () => {
  const hourMs = 60 * 60 * 1000
  const now = Date.UTC(2026, 10, 26, 16)

  it('keeps the last request status through idle hours and leaves earlier hours empty', () => {
    const bars = buildAvailabilityBars(
      [{ ts: (now - 2 * hourMs) / 1000, success_rate: 100 }],
      now,
      4
    )

    expect(bars.map((bar) => bar.successRate)).toEqual([
      undefined,
      100,
      100,
      100,
    ])
    expect(bars.map((bar) => bar.hasRequest)).toEqual([
      false,
      true,
      false,
      false,
    ])
  })

  it('keeps recent historical hours and clears hours after the 48-hour idle limit', () => {
    const bars = buildAvailabilityBars(
      [{ ts: (now - 49 * hourMs) / 1000, success_rate: 100 }],
      now,
      24
    )

    expect(bars[0].successRate).toBe(100)
    expect(bars.at(-1)?.successRate).toBeUndefined()
  })
})
