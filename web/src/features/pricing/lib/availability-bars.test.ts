import { describe, expect, it } from 'vitest'

import { buildAvailabilityBars, catalogActivityRank } from './availability-bars'

describe('buildAvailabilityBars', () => {
  const hourMs = 60 * 60 * 1000
  const now = Date.UTC(2026, 10, 26, 16)

  it('ranks real requests ahead of carried status and blank histories regardless of success', () => {
    const rank = (age: number, rate: number) =>
      catalogActivityRank([{ ts: (now - age * hourMs) / 1000, success_rate: rate }], now)
    expect(rank(1, 0)).toBe(rank(1, 100))
    expect(rank(1, 0)).toBeGreaterThan(rank(23, 100))
    expect(rank(23, 0)).toBeGreaterThan(catalogActivityRank([], now))
    expect(rank(80, 100)).toBe(catalogActivityRank([], now))
  })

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
