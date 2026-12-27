import { describe, expect, it } from 'vitest'

import { currentAccountPage } from '../../account-pages'
import type { Entry } from '../api'
import {
  groupRecords,
  monthStart,
  periods,
  report,
  scale,
  series,
  summarize,
} from '../ledger'
import { marginSearch } from '../search'

const now = monthStart('2026-03') + 3600
const line: Entry = {
  id: 9,
  created_at: now,
  user_id: 3,
  channel_id: 7,
  model: 'model',
  group: 'team',
  channel_name: 'channel',
  price: 1,
  cost: 0.000102,
  commission: 0.1,
  source: 'bill',
  portions: [],
}

describe('cost and margin report', () => {
  it('opens under Accounts and upstreams', () => {
    expect(currentAccountPage('/admin/cost-margin')?.label).toBe(
      'Cost and margin'
    )
  })

  it('preserves bookmarked filters without leaking generic route keys', () => {
    const search = marginSearch.parse({
      view: 'model',
      unit: 'daily',
      metric: 'commission',
    })
    expect(search).toEqual({
      dimension: 'model',
      basis: 'daily',
      compareMetric: 'commission',
    })
    expect(groupRecords([line], search)[0].key).toBe('model')
  })

  it('uses the same reconciled calls for the equation and leaves unpriced calls in details', () => {
    const data = report(
      {
        items: [line, { ...line, id: 10, cost: null, source: 'unknown' }],
        earliest: 0,
      },
      periods(now)[1]
    )
    expect(data.ready).toEqual([line])
    expect(data.summary).toMatchObject({ price: 1, cost: 0.000102 })
    expect(data.summary.margin).toBeCloseTo(0.899898, 8)
    expect(summarize(data.entries)).toMatchObject({
      price: 2,
      cost: null,
      margin: null,
    })
    const pending = report({ items: [data.entries[1]], earliest: 0 }, data.span)
    expect(pending.summary.price).toBe(1)
    expect(scale(pending.summary.margin, data.span, false, false)).toBeNull()
  })

  it('keeps a known upstream amount visible when a grouped channel has pending calls', () => {
    const rows = groupRecords(
      [line, { ...line, id: 10, cost: null, source: 'unknown' }],
      { dimension: 'channel' }
    )
    expect(rows[0].cost).toBeNull()
    expect(rows[0].knownCost).toBe(0.000102)
  })

  it('counts a complete aggregated upstream batch once without assigning it per call', () => {
    const first: Entry = {
      ...line,
      id: 21,
      cost: null,
      source: 'unknown',
      cost_batch: { first_id: 21, last_id: 22, calls: 2, cost: 0.4 },
    }
    const second: Entry = {
      ...first,
      id: 22,
      price: 2,
      cost_batch: first.cost_batch,
    }
    const rows = groupRecords([first, second], { dimension: 'channel' })
    expect(rows[0].cost).toBeCloseTo(0.4)
    expect(rows[0].commission).toBeCloseTo(0.2)
    expect(rows[0].combined).toBeCloseTo(0.6)
    expect(rows[0].margin).toBeCloseTo(2.4)
    expect(rows[0].batchCalls).toBe(2)
    expect(first.cost).toBeNull()
    expect(second.cost).toBeNull()
  })

  it('counts a shared upstream batch once without assigning it to either channel', () => {
    const pair = [196, 280].map((channel_id, index): Entry => ({
      ...line,
      channel_id,
      id: 21 + index,
      cost: null,
      source: 'unknown',
      cost_batch: {
        id: 8,
        cross_channel: true,
        first_id: 21,
        last_id: 22,
        calls: 2,
        cost: 0.4,
      },
    }))
    const data = report({ items: pair, earliest: 0 }, periods(now)[0])
    expect(data.summary.cost).toBeCloseTo(0.4)
    expect(data.summary.margin).toBeCloseTo(1.4)
    expect(
      groupRecords(pair, { dimension: 'channel' }).map((row) => row.cost)
    ).toEqual([null, null])
  })

  it('selects unallocated costs by sample end and excludes them from the profit equation', () => {
    const span = periods(now)[0]
    const interval = {
      channel_id: 224,
      channel_name: 'Example',
      from_sampled_at: span.start - 60,
      to_sampled_at: span.start,
      amount: 0.4,
      calls: 2,
      reason: 'multiple_pending_calls',
    }
    const unallocatedCosts = [
      interval,
      { ...interval, from_sampled_at: 0, to_sampled_at: span.start - 1 },
      { ...interval, from_sampled_at: span.end - 60, to_sampled_at: span.end },
    ]
    const data = report({ items: [line], earliest: 0, unallocatedCosts }, span)
    expect(data.unallocatedCosts).toEqual([interval])
    expect(data.summary.cost).toBe(0.000102)
    expect(data.summary.margin).toBeCloseTo(0.899898, 8)
    expect(data.ready).toEqual([line])
  })

  it('leaves batch costs pending when the selected range omits part of the batch', () => {
    const first: Entry = {
      ...line,
      id: 21,
      cost: null,
      source: 'unknown',
      cost_batch: { first_id: 21, last_id: 22, calls: 2, cost: 0.4 },
    }
    const data = report({ items: [first], earliest: 0 }, periods(now)[1])
    expect(data.summary.cost).toBeNull()
    expect(data.summary.margin).toBeNull()
  })

  it('uses complete batches across dimensions without counting split groups twice', () => {
    const pair = [21, 22].map((id): Entry => ({
      ...line,
      id,
      cost: null,
      source: 'unknown',
      cost_batch: { first_id: 21, last_id: 22, calls: 2, cost: 0.4 },
    }))
    for (const dimension of ['user', 'channel', 'model', 'group'] as const) {
      const row = groupRecords(pair, { dimension })[0]
      expect(row.knownCalls).toBe(2)
      expect(row.cost).toBe(0.4)
    }
    const split = [pair[0], { ...pair[1], group: 'other' }]
    expect(
      groupRecords(split, { dimension: 'group' }).map((r) => r.cost)
    ).toEqual([null, null])
    expect(groupRecords(pair, { source: 'unknown' })).toHaveLength(0)
  })

  it('uses the same reconciled amounts for display, sorting and the loss filter', () => {
    const mixed = [
      { ...line, price: 1, cost: 2 },
      { ...line, id: 10, price: 100, cost: null, source: 'unknown' as const },
      { ...line, id: 11, price: 2, user_id: 2 },
    ]
    const rows = groupRecords(mixed, { sort: 'price', order: 'desc' })
    expect(rows.map((r) => r.key)).toEqual(['2', '3'])
    const losses = groupRecords(mixed, { loss: true })
    expect(losses).toHaveLength(1)
    expect(losses[0].totals).toMatchObject({
      price: 1,
      cost: 2,
      commission: 0.1,
      margin: -1.1,
    })
    expect(losses[0].count).toBe(2)
  })

  it('preserves known spend and cost without inventing missing commissions', () => {
    const data = report(
      { items: [{ ...line, commission: null }], earliest: 0 },
      periods(now)[0]
    )
    const point = series(data)[0]
    expect(point.amounts).toEqual([1, 0.000102, null])
    expect(point.pending).toBe(true)
  })

  it('uses calendar days, exclusive ends and no projection for partial history', () => {
    const span = periods(now, '2024-02')[4]
    expect(span.days).toBe(29)
    const data = report(
      {
        items: [{ ...line, created_at: span.end }],
        earliest: span.start + 86400,
      },
      span
    )
    expect(data.entries).toHaveLength(0)
    expect(series(data)[0].pending).toBe(true)
    expect(series(data)[1].pending).toBe(false)
    expect(scale(58, span, true, false)).toBe(2)
    expect(scale(58, span, false, data.partial)).toBeNull()
    expect(scale(0.000102, periods(now)[0], false, false)).toBeCloseTo(
      0.003162,
      8
    )
  })
})
