/*
Copyright (C) 2023-2026 QuantumNous
*/
import { expect, test, vi } from 'vitest'

import {
  accountRemaining,
  logRangePreset,
  usageSummary,
} from '../usage-summary'
import { getDefaultTimeRange } from '../utils'

test('the default log range stays on the local calendar date near midnight', () => {
  const now = new Date(2026, 11, 31, 23, 35, 12)
  vi.useFakeTimers({ now })
  try {
    const { start, end } = getDefaultTimeRange()
    expect(start).toEqual(new Date(2026, 11, 31))
    expect(end).toEqual(new Date(2026, 11, 31, 23, 59, 59, 999))
    expect(logRangePreset(start, end, now)).toBe('today')
    expect(
      logRangePreset(start, new Date(2026, 11, 31, 12), now)
    ).toBeUndefined()
  } finally {
    vi.useRealTimers()
  }
})

test('account balance uses remaining and used quota, keeping missing accounts distinct from exhausted accounts', () => {
  expect(accountRemaining(380, 120)).toBe(76)
  expect(accountRemaining(0, 120)).toBe(0)
  expect(accountRemaining(2, 0)).toBe(100)
  expect(accountRemaining(-1, 2)).toBe(0)
  expect(accountRemaining(0, 0)).toBeNull()
  expect(accountRemaining(undefined, 2)).toBeNull()
  expect(accountRemaining(Number.NaN, 50)).toBeNull()
})

test('trend orders periods, combines models and calculates shares from cost rather than request count', () => {
  const rows = [
    {
      model_name: 'chat-a',
      created_at: 300,
      count: 6,
      quota: 10,
      token_used: 40,
    },
    {
      model_name: 'chat-b',
      created_at: 200,
      count: 9,
      quota: 40,
      token_used: 80,
    },
    {
      model_name: 'chat-a',
      created_at: 200,
      count: 2,
      quota: 50,
      token_used: 5,
    },
  ]
  expect(usageSummary(rows)).toEqual({
    requests: 17,
    points: [
      { at: 200, count: 11, quota: 90, tokens: 85 },
      { at: 300, count: 6, quota: 10, tokens: 40 },
    ],
    models: [
      { name: 'chat-a', cost: 60, percent: 60 },
      { name: 'chat-b', cost: 40, percent: 40 },
    ],
  })
  expect(usageSummary(rows, 'CHAT-A')).toMatchObject({
    requests: 8,
    models: [{ name: 'chat-a', percent: 100 }],
  })
  expect(usageSummary([], 'chat')).toEqual({
    requests: 0,
    points: [],
    models: [],
  })
})

test('daily trend combines records across models, leaving totals and local day boundaries intact', () => {
  const point = (day: number, hour: number) => ({
    model_name: 'chat',
    count: 1,
    quota: 10,
    token_used: 50,
    created_at: new Date(2026, 11, day, hour).getTime() / 1000,
  })
  const { requests, points } = usageSummary(
    [point(1, 3), point(1, 22), point(2, 0)],
    undefined,
    'day'
  )
  expect(requests).toBe(3)
  expect(points).toEqual([
    { at: point(1, 0).created_at, count: 2, quota: 20, tokens: 100 },
    { at: point(2, 0).created_at, count: 1, quota: 10, tokens: 50 },
  ])
})

test('the model filter excludes similarly named models unless a wildcard was requested', () => {
  const rows = ['gpt-5.4', 'gpt-5.4-mini', 'other/gpt-5.4'].map((name) => ({
    model_name: name,
    created_at: 3600,
    count: 1,
    quota: 10,
  }))
  expect(usageSummary(rows, 'gpt-5.4')).toMatchObject({
    requests: 1,
    models: [{ name: 'gpt-5.4', cost: 10, percent: 100 }],
  })
  expect(usageSummary(rows, 'gpt-5.4%').requests).toBe(2)
  expect(usageSummary(rows, '%gpt-5.4%').requests).toBe(3)
})
