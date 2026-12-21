import { describe, expect, it } from 'vitest'

import {
  activityDays,
  aggregateUsage,
  localDay,
  previousTotal,
  rankUsage,
} from '../overview-usage'

const start = new Date(2026, 0, 30).getTime() / 1000
const end = localDay(start, 3) - 1
const rows = [
  { created_at: start - 1, count: 99, quota: 100 },
  { created_at: start, count: 1, quota: 9, token_used: 300, model_name: 'b' },
  {
    created_at: start + 3600,
    count: 1,
    quota: 3,
    token_used: 200,
    model_name: 'a',
  },
  {
    created_at: localDay(start, 2),
    count: 4,
    quota: 2,
    token_used: 500,
    model_name: 'b',
  },
  { created_at: end + 1, count: 99, quota: 100 },
]

describe('overview usage', () => {
  it('fills idle calendar days and keeps the same totals by hour across a month boundary', () => {
    const days = aggregateUsage(start, end, rows)
    const hours = aggregateUsage(start, end, rows, [], true)
    expect(days.points.map((p) => p.requests)).toEqual([2, 0, 4])
    expect(days.total).toMatchObject({ requests: 6, tokens: 1000, credits: 14 })
    expect(days.recent).toBe(2)
    expect(hours.total).toEqual(days.total)
    expect(hours.points.filter((p) => p.tokens).map((p) => p.tokens)).toEqual([
      300, 200, 500,
    ])
  })

  it('ranks merged models by the chosen metric without inferring missing input or output', () => {
    const usage = aggregateUsage(start, end, rows)
    expect(rankUsage(usage, 'tokens')).toEqual([
      { name: 'b', value: 800, share: 0.8 },
      { name: 'a', value: 200, share: 0.2 },
    ])
    expect(rankUsage(usage, 'output')).toEqual([])
    const split = aggregateUsage(start, end, rows, [
      {
        created_at: start,
        model_name: 'a',
        prompt_tokens: 120,
        completion_tokens: 80,
      },
      {
        created_at: start,
        model_name: 'b',
        prompt_tokens: 20,
        completion_tokens: 280,
      },
    ])
    expect(rankUsage(split, 'input')[0].name).toBe('a')
    expect(rankUsage(split, 'output')[0].name).toBe('b')
    expect(split.total).toMatchObject({ input: 140, output: 360, tokens: 1000 })
  })

  it('keeps only the first partial UTC bucket already filtered to the requested interval', () => {
    const first = Math.floor(start / 3600) * 3600
    const split = [first - 3600, first, first + 3600].map((created_at) => ({
      created_at,
      model_name: 'a',
      prompt_tokens: 20,
      completion_tokens: 30,
    }))
    const data = aggregateUsage(first + 1800, first + 3599, [], split)
    expect(data.total).toMatchObject({ input: 20, output: 30 })
  })

  it('replaces overlapping history including idle dates and compares only complete periods', () => {
    const history = [
      { created_at: localDay(start, -4), count: 100 },
      { created_at: localDay(start, -3), count: 4 },
      { created_at: localDay(start, -1), count: 5 },
      { created_at: start, count: 90 },
      { created_at: localDay(start, 1), count: 90 },
    ]
    const live = aggregateUsage(start, end, rows).points
    const calendar = activityDays(localDay(start, -3), end, history, live)
    expect(calendar.map((p) => p.requests)).toEqual([4, 0, 5, 2, 0, 4])
    expect(previousTotal(calendar, 3, 'requests')).toBe(9)
    expect(previousTotal(calendar.slice(1), 3, 'requests')).toBeNull()
  })
})
