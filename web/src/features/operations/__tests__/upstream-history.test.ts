import { describe, expect, it } from 'vitest'

import { beijingDay, summarizeSamples } from '../upstream-data'

describe('upstream snapshots', () => {
  it('uses the last balance per channel and counts drops but excludes top-ups', () => {
    const base = { channel_id: 1, sampled_at: 1700000000, unit: 'USD', rate: 1 }
    const history = summarizeSamples([
      { ...base, amount: 10 },
      { ...base, channel_id: 2, amount: 5 },
      { ...base, sampled_at: base.sampled_at + 60, amount: 8, rate: 2 },
      { ...base, sampled_at: base.sampled_at + 120, amount: 11, rate: 2 },
      {
        ...base,
        sampled_at: base.sampled_at + 180,
        amount: 1,
        unit: 'EUR',
        rate: 2,
      },
    ])
    expect(history.days).toEqual([
      { day: beijingDay(base.sampled_at), unit: 'USD', balance: 5, spend: 2 },
      { day: beijingDay(base.sampled_at), unit: 'EUR', balance: 1, spend: 0 },
    ])
    expect(history.changes).toHaveLength(1)
    expect(history.changes[0]).toMatchObject({
      channel_id: 1,
      from: 1,
      rate: 2,
    })
  })
})
