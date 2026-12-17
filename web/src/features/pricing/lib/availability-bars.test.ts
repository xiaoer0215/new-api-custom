import { describe, expect, it } from 'vitest'

import {
  buildAvailabilityBars,
  buildWeeklyAvailabilityBars,
  catalogActivityRank,
} from './availability-bars'

describe('buildAvailabilityBars', () => {
  const hourMs = 60 * 60 * 1000
  const now = Date.UTC(2026, 10, 26, 16)

  it('ranks real requests ahead of carried status and blank histories regardless of success', () => {
    const rank = (age: number, rate: number) =>
      catalogActivityRank(
        [{ ts: (now - age * hourMs) / 1000, success_rate: rate }],
        now
      )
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

it('keeps the latest valid sample per six-hour window and carries it for less than 48 hours', () => {
  const hour = 3600000
  const now = Date.UTC(2026, 11, 16, 12, 15)
  const samples = [
    { ts: now / 1000, success_rate: 0 },
    { ts: now - 3 * hour, success_rate: 95 },
    { ts: now + 1, success_rate: 100 },
    { ts: now - 6 * hour, success_rate: 83 },
    { ts: now - 167 * hour, success_rate: 100 },
    { ts: now - 168 * hour, success_rate: 13 },
    { ts: now - 12 * hour, success_rate: Number.NaN },
  ]
  const bars = buildWeeklyAvailabilityBars(samples, now)
  expect(bars).toHaveLength(28)
  expect(
    bars.filter((bar) => bar.hasRequest).map((bar) => bar.successRate)
  ).toEqual([100, 83, 0])
  expect(bars[1]).toMatchObject({ successRate: 100, hasRequest: false })
  expect(bars[25].successRate).toBeUndefined()
  expect(bars[8].successRate).toBeUndefined()
  expect(bars[27].ts).toBe(now)
  expect(
    buildWeeklyAvailabilityBars([], now).every((bar) => !bar.hasRequest)
  ).toBe(true)
})

it('uses the same idle cutoff for hourly and weekly bars without extending the window on carry', () => {
  const hour = 3600000
  const now = Date.UTC(2026, 11, 17, 12)
  for (const age of [47, 48]) {
    const samples = [{ ts: (now - age * hour) / 1000, success_rate: 0 }]
    const expected = age === 47 ? 0 : undefined
    for (const bars of [
      buildAvailabilityBars(samples, now),
      buildWeeklyAvailabilityBars(samples, now),
    ]) {
      expect(bars.at(-1)?.successRate).toBe(expected)
      expect(bars.at(-1)?.hasRequest).toBe(false)
    }
  }
})

it('does not backfill before the first group request and updates the next idle window after recovery', () => {
  const now = Date.UTC(2026, 11, 17, 12)
  const hour = 3600000
  const samples = [
    { ts: (now - 6 * hour) / 1000, success_rate: 100 },
    { ts: now - 21 * hour, success_rate: 0 },
    { ts: now - 20 * hour, success_rate: 82 },
    { ts: now - 18 * hour, success_rate: -1 },
  ]
  const weekly = buildWeeklyAvailabilityBars(samples, now)
  expect(weekly.slice(-5).map((bar) => bar.successRate)).toEqual([
    undefined,
    82,
    82,
    100,
    100,
  ])
  expect(weekly.slice(-5).map((bar) => bar.hasRequest)).toEqual([
    false,
    true,
    false,
    true,
    false,
  ])
})
