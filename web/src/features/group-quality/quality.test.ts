/*
Copyright (C) 2023-2026 QuantumNous
*/
import { describe, expect, it } from 'vitest'

import {
  aggregate,
  findSelection,
  selectedChannel,
  selectGroups,
  type Run,
} from './quality'

const now = 1800000000
const run = (id: number, status: string, ago = 0, svg = true): Run => ({
  id,
  status,
  recorded: now - ago,
  has_svg: svg,
})
const group = (key: string, runs: Run[]) => ({
  key,
  name: key,
  models: 2,
  runs,
})
describe('group quality', () => {
  it('scopes totals and channels by exact group without opening a detail dialog', () => {
    const groups = [
      group('pro', [
        { ...run(1, 'pass'), channel_key: 'a' },
        { ...run(2, 'degraded'), channel_key: 'b' },
      ]),
      group('pro-plus', [run(3, 'pass')]),
    ]
    const scoped = aggregate({ now, groups }, 48, 'pro')
    expect(scoped.groups).toBe(1)
    expect(scoped.totals.rate).toBe(0.5)
    expect(scoped.rows.map((r) => r.channel)).toEqual(['a', 'b'])
    expect(selectedChannel(scoped.rows, { scope: 'pro' })).toBeUndefined()
    expect(selectGroups(scoped.rows, { filter: 'pass' })).toHaveLength(1)
    expect(aggregate({ now, groups }, 48).totals.valid).toBe(3)
  })

  it('keeps independent channel histories, filters and bookmarks within one group', () => {
    const first = {
      ...run(12, 'pass'),
      channel_key: 'a',
      channel_number: 1,
      channel_models: 1,
    }
    const second = {
      ...run(13, 'degraded'),
      channel_key: 'b',
      channel_number: 2,
      channel_models: 2,
    }
    const earlier = { ...first, id: 11, recorded: now - 4000 }
    const data = aggregate(
      { now, groups: [group('g', [second, first, earlier])] },
      48
    )
    expect(data.groups).toBe(1)
    expect(data.totals.valid).toBe(3)
    const [a, b] = data.rows
    expect(a.models).toBe(1)
    expect(a.counts.rate).toBe(1)
    expect(b.models).toBe(2)
    expect(b.counts.rate).toBe(0)
    expect(selectGroups(data.rows, { filter: 'degraded' })).toEqual([b])
    expect(selectedChannel(data.rows, { group: 'g', run: 13 })).toBe(b)
    expect(
      selectedChannel(data.rows, { group: 'g', channel: 'b', age: 2 })
    ).toBe(b)
    expect(
      selectedChannel(data.rows, { group: 'g', channel: 'removed' })
    ).toBeUndefined()
    expect(findSelection(b, { run: 12 })).toBeUndefined()
    expect(findSelection(a, { age: 1 })?.run).toBe(earlier)
  })
  it('deduplicates shared runs and uses a degraded sample for a mixed hour', () => {
    const shared = run(2, 'degraded', 90)
    const data = aggregate(
      {
        now,
        groups: [
          group('one', [run(1, 'pass'), shared, shared]),
          group('two', [shared, run(3, 'self_review_error')]),
        ],
      },
      12
    )
    expect(data.totals).toEqual({
      valid: 2,
      good: 1,
      bad: 1,
      unknown: 1,
      rate: 0.5,
    })
    expect(data.rows[0].current.sample?.id).toBe(2)
    expect(data.rows[1].counts.rate).toBe(0)
    expect(selectGroups(data.rows, { q: 'TWO', filter: 'degraded' })).toEqual([
      data.rows[1],
    ])
  })
  it('never substitutes a passing SVG or a different test for the selected result', () => {
    const runs = [
      run(1, 'pass'),
      run(2, 'degraded', 30, false),
      run(3, 'generator_error', 3600),
      run(4, 'pass', 43200),
    ]
    const { rows, totals } = aggregate({ groups: [group('a', runs)], now }, 12)
    expect(totals.valid).toBe(2)
    expect(rows[0].current.sample).toEqual(runs[1])
    expect(findSelection(rows[0], { run: 4 })).toBeUndefined()
    expect(findSelection(rows[0], { age: 1 })?.hour.result).toBe('unknown')
    expect(findSelection(rows[0], { age: 2 })?.hour.result).toBe('idle')
    expect(findSelection(rows[0], { run: 1 })?.run).toEqual(runs[0])
  })
  it('keeps the last probe visible between scheduled tests without filling idle hours', () => {
    const last = run(9, 'degraded', 14400)
    const { rows } = aggregate(
      { groups: [group('slow', [last, run(10, 'pass', 21600)])], now },
      12
    )
    expect(rows[0].current.result).toBe('idle')
    expect(findSelection(rows[0], {})?.run).toBe(last)
    expect(findSelection(rows[0], { age: 0 })?.run).toBeUndefined()
    expect(selectGroups(rows, { filter: 'degraded' })).toHaveLength(1)
  })
  it('retains all completed probes across channels when a newer probe fails', () => {
    const ok = run(1, 'pass', 3820)
    const bad = run(2, 'degraded', 3900)
    const prior = run(3, 'pass', 8100)
    const { rows } = aggregate(
      {
        now,
        groups: [
          group('shared', [
            run(4, 'generator_error', 0, false),
            ok,
            bad,
            prior,
          ]),
        ],
      },
      48
    )
    expect(rows[0].latest.sample).toBe(bad)
    expect(rows[0].latest.runs).toEqual([ok, bad])
    expect(rows[0].counts.valid).toBe(3)
    expect(findSelection(rows[0], { run: 3 })?.run).toBe(prior)
  })
  it('does not report 100% for missing or inconclusive results', () => {
    const data = aggregate(
      {
        now,
        groups: [group('empty', []), group('error', [run(9, 'candy_error')])],
      },
      48
    )
    expect(data.totals.rate).toBeNull()
    expect(data.rows.map((row) => row.counts.rate)).toEqual([null, null])
  })
})
