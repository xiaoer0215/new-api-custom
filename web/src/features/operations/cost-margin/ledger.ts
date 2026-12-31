import type { Entry, Ledger } from './api'
import type { MarginSearch } from './search'

export const unitDay = 86400
const zoneOffset = 8 * 3600
export const dayStart = (timestamp: number) =>
  Math.floor((timestamp + zoneOffset) / unitDay) * unitDay - zoneOffset
export const calendarDate = (timestamp: number) =>
  new Date((timestamp + zoneOffset) * 1000)
export const monthKey = (timestamp: number) =>
  calendarDate(timestamp).toISOString().slice(0, 7)
export const monthStart = (key: string) =>
  Date.parse(`${key}-01T00:00:00+08:00`) / 1000
export function moveMonth(key: string, delta: number) {
  const day = calendarDate(monthStart(key))
  day.setUTCMonth(day.getUTCMonth() + delta)
  return day.toISOString().slice(0, 7)
}
export type Interval = {
  start: number
  end: number
  days: number
  monthDays: number
  key: string
  full: boolean
}
export function periods(now: number, key?: string): Interval[] {
  const end = dayStart(now) + unitDay
  const current = monthKey(now)
  const monthDays =
    (monthStart(moveMonth(current, 1)) - monthStart(current)) / unitDay
  const quick = [1, 7, 30, calendarDate(now).getUTCDate()].map((days) => ({
    start: end - days * unitDay,
    end,
    days,
    monthDays,
    key: current,
    full: false,
  }))
  if (key && key < current && yearValid(key)) {
    const first = monthStart(key)
    const next = monthStart(moveMonth(key, 1))
    const days = (next - first) / unitDay
    quick.push({
      start: first,
      end: next,
      days,
      monthDays: days,
      key,
      full: true,
    })
  }
  return quick
}
function yearValid(key: string) {
  return /^\d{4}-(?:0[1-9]|1[0-2])$/.test(key) && monthStart(key) > 0
}

export const metrics = ['price', 'cost', 'commission', 'margin'] as const
export const dimensions = ['user', 'channel', 'model', 'group'] as const
export const columns = [
  'count',
  'price',
  'cost',
  'commission',
  'combined',
  'margin',
  'rate',
] as const
export type Dimension = (typeof dimensions)[number]
export type Metric = (typeof metrics)[number]
export function dimensionOf(row: Entry, view: Dimension) {
  if (view === 'user') return String(row.user_id)
  if (view === 'channel') return String(row.channel_id)
  return row[view]
}
// A batch is a source of cost information even when a filtered view
// cannot attribute that total to its own subset of the calls.
export function costSource(row: Entry) {
  if (row.cost === null && row.cost_batch) return 'batch'
  return row.source
}

function amounts(
  count: number,
  price: number,
  cost: number | null,
  commission: number | null
) {
  const combined =
    cost === null || commission === null ? null : cost + commission
  const margin = combined === null ? null : price - combined
  const rate = margin === null || !price ? null : margin / price
  return { count, price, cost, commission, combined, margin, rate }
}
export type Amounts = ReturnType<typeof amounts>

// Count each aggregate once, and only when all its members are in this
// selection. An individual bill always takes precedence over a batch.
function summarizeWithBatches(rows: Entry[]) {
  let price = 0
  let cost = 0
  let commission = 0
  let priced = 0
  let assigned = 0
  let batchCalls = 0
  let readyCost = 0
  const readyRows: Entry[] = []
  const batches = new Map<string, Entry[]>()
  for (const row of rows) {
    price += row.price
    if (row.commission !== null) {
      assigned++
      commission += row.commission
    }
    if (row.cost !== null && row.source !== 'unknown') {
      priced++
      cost += row.cost
      if (row.commission !== null) {
        readyCost += row.cost
        readyRows.push(row)
      }
    } else if (row.cost_batch) {
      const batch = row.cost_batch
      // Older responses lack a batch ID. Log IDs are unique across channels.
      const key = batch.id
        ? `batch:${batch.id}`
        : `${batch.first_id}:${batch.last_id}`
      const calls = batches.get(key)
      if (calls) calls.push(row)
      else batches.set(key, [row])
    }
  }
  for (const calls of batches.values()) {
    const batch = calls[0].cost_batch
    if (!batch || batch.calls < 2 || calls.length !== batch.calls) continue
    const ids = new Set(calls.map((row) => row.id))
    if (
      ids.size !== batch.calls ||
      !ids.has(batch.first_id) ||
      !ids.has(batch.last_id) ||
      calls.some(
        (row) =>
          row.cost !== null ||
          row.id < batch.first_id ||
          row.id > batch.last_id ||
          row.cost_batch?.calls !== batch.calls ||
          row.cost_batch.first_id !== batch.first_id ||
          row.cost_batch.last_id !== batch.last_id ||
          row.cost_batch.cost !== batch.cost
      )
    ) {
      continue
    }
    priced += batch.calls
    cost += batch.cost
    if (calls.some((row) => row.commission === null)) continue
    readyCost += batch.cost
    batchCalls += batch.calls
    for (const row of calls) readyRows.push(row)
  }

  const knownCost = priced > 0 ? cost : null
  const knownCommission = assigned > 0 ? commission : null
  const summary = amounts(
    rows.length,
    price,
    priced === rows.length ? knownCost : null,
    assigned === rows.length ? knownCommission : null
  )
  // All columns in a profit equation must refer to the same set of calls.
  // Without a complete equation, retain the available individual amounts.
  let totals = summary
  if (readyRows.length > 0 && readyRows.length !== rows.length) {
    totals = amounts(
      readyRows.length,
      readyRows.reduce((sum, row) => sum + row.price, 0),
      readyCost,
      readyRows.reduce((sum, row) => sum + (row.commission ?? 0), 0)
    )
  } else if (!readyRows.length) {
    totals = { ...summary, cost: knownCost, commission: knownCommission }
  }
  return { summary, totals, readyRows, knownCost, batchCalls }
}

export function summarize(rows: Entry[]) {
  return summarizeWithBatches(rows).summary
}

export type RecordGroup = Amounts & {
  key: string
  rows: Entry[]
  totals: Amounts
  knownCost: number | null
  knownCalls: number
  batchCalls: number
}

export function summarizeGroup(key: string, calls: Entry[]): RecordGroup {
  const stats = summarizeWithBatches(calls)
  return {
    ...stats.summary,
    totals: stats.totals,
    key,
    rows: calls,
    knownCost: stats.knownCost,
    knownCalls: stats.readyRows.length,
    batchCalls: stats.batchCalls,
  }
}
export function report(data: Ledger, span: Interval) {
  const entries = data.items.filter(
    (r) => r.created_at >= span.start && r.created_at < span.end
  )
  const accounting = summarizeWithBatches(entries)
  const ready = accounting.readyRows
  const partial = data.earliest > 0 && dayStart(data.earliest) > span.start
  // Match the trend and breakdown. If no calls can be reconciled yet,
  // still show the known spend without inventing missing costs or profit.
  return {
    span,
    entries,
    channelSamples: data.channelSamples ?? [],
    // A shared ledger can supply several windows in a period comparison.
    // Attribute each unsplit interval to the time its ending sample landed.
    unallocatedCosts: (data.unallocatedCosts ?? []).filter(
      (row) => row.to_sampled_at >= span.start && row.to_sampled_at < span.end
    ),
    ready,
    partial,
    earliest: data.earliest,
    summary: accounting.totals,
    knownCalls: ready.length,
    batchCalls: accounting.batchCalls,
  }
}
export type Report = ReturnType<typeof report>
export function scale(
  value: number | null,
  span: Interval,
  daily: boolean,
  partial: boolean
) {
  if (value == null || partial) return null
  return (value * (daily ? 1 : span.monthDays)) / span.days
}
export function groupRecords(items: Entry[], search: MarginSearch) {
  const view = search.dimension ?? 'user'
  const grouped = new Map<string, Entry[]>()
  for (const row of items) {
    if (search.affiliate && !(row.commission != null && row.commission > 0)) {
      continue
    }
    if (search.source && costSource(row) !== search.source) continue
    const key = dimensionOf(row, view)
    const rows = grouped.get(key)
    if (rows) rows.push(row)
    else grouped.set(key, [row])
  }
  const rows: RecordGroup[] = []
  for (const [key, calls] of grouped) {
    const summary = summarizeGroup(key, calls)
    if (
      search.loss &&
      (summary.totals.margin === null || summary.totals.margin >= 0)
    ) {
      continue
    }
    rows.push(summary)
  }
  const sort = search.sort ?? 'price'
  const dir = search.order === 'asc' ? 1 : -1
  return rows.sort((a, b) => {
    const left = sort === 'count' ? a.count : a.totals[sort]
    const right = sort === 'count' ? b.count : b.totals[sort]
    if (left === null || right === null) {
      return Number(left === null) - Number(right === null)
    }
    return (left - right) * dir
  })
}
export function series(data: Report) {
  const hourly = data.span.days === 1
  const step = hourly ? 7200 : unitDay
  const n = hourly ? 12 : data.span.days
  const bins = Array.from({ length: n }, (_, i) => ({
    at: data.span.start + i * step,
    rows: [] as Entry[],
  }))
  for (const r of data.entries) {
    bins[Math.floor((r.created_at - data.span.start) / step)].rows.push(r)
  }
  return bins.map((bin) => {
    const { totals, readyRows } = summarizeWithBatches(bin.rows)
    const outsideRetention = data.partial && bin.at < dayStart(data.earliest)
    const values = [totals.price, totals.cost, totals.commission]
    if (!bin.rows.length) values.fill(0)
    if (outsideRetention) values.fill(null)
    return {
      at: bin.at,
      hasCalls: bin.rows.length > 0,
      amounts: values,
      pending: outsideRetention || readyRows.length < bin.rows.length,
    }
  })
}
