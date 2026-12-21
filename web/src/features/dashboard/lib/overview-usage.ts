import type { TokenBreakdown } from '../api'
import type { QuotaDataItem } from '../types'

export type UsageMetric = 'requests' | 'tokens' | 'credits' | 'input' | 'output'
export type UsagePoint = Record<UsageMetric, number> & { timestamp: number }
export type ModelUsage = { name: string; value: number; share: number }

export function localDay(timestamp: number, offset = 0) {
  const d = new Date(timestamp * 1000)
  return (
    new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime() /
    1000
  )
}

function emptyPoint(timestamp: number): UsagePoint {
  return { timestamp, tokens: 0, requests: 0, credits: 0, input: 0, output: 0 }
}

function addQuota(point: UsagePoint, row: QuotaDataItem) {
  point.credits += Number(row.quota) || 0
  point.requests += Number(row.count) || 0
  point.tokens += Number(row.token_used) || 0
}

// Quota rows use UTC hour boundaries. Step through actual hours for the
// chart and through local calendar dates for daily totals, including DST.
export function aggregateUsage(
  start: number,
  end: number,
  rows: QuotaDataItem[],
  split: TokenBreakdown[] = [],
  hourly = false
) {
  const points = new Map<number, UsagePoint>()
  const models = new Map<string, UsagePoint>()
  const total = emptyPoint(start)
  const hour = (time: number) => Math.floor(time / 3600) * 3600
  const bucket = hourly ? hour : localDay
  for (
    let time = bucket(start);
    time <= end;
    time = hourly ? time + 3600 : localDay(time, 1)
  ) {
    points.set(time, emptyPoint(time))
  }
  function modelUsage(name = '') {
    const found = models.get(name)
    if (found) return found
    const entry = emptyPoint(start)
    models.set(name, entry)
    return entry
  }
  let recent = 0
  for (const row of rows) {
    if (row.created_at < start || row.created_at > end) continue
    const point = points.get(bucket(row.created_at))
    if (!point) continue
    addQuota(point, row)
    addQuota(total, row)
    addQuota(modelUsage(row.model_name), row)
    if (row.created_at > end - 86400) recent += Number(row.quota) || 0
  }
  for (const row of split) {
    // The server filters logs before truncating to UTC hours. The first
    // bucket may straddle midnight in a non-whole-hour time zone.
    if (row.created_at < hour(start) || row.created_at > end) continue
    const point = points.get(bucket(Math.max(start, row.created_at)))
    if (!point) continue
    for (const target of [point, total, modelUsage(row.model_name)]) {
      target.input += Number(row.prompt_tokens) || 0
      target.output += Number(row.completion_tokens) || 0
    }
  }
  return { points: [...points.values()], total, models, recent }
}

export function rankUsage(
  usage: ReturnType<typeof aggregateUsage>,
  metric: UsageMetric
): ModelUsage[] {
  const sum = usage.total[metric]
  if (sum <= 0) return []
  return Array.from(usage.models, ([name, values]) => ({
    name,
    value: values[metric],
    share: values[metric] / sum,
  }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
}

// Replace the overlapping dates of the cached history with the current data,
// including days with no requests. Never count the same hourly bucket twice.
export function activityDays(
  start: number,
  end: number,
  history: QuotaDataItem[],
  live: UsagePoint[]
) {
  const cutoff = live[0]?.timestamp ?? end + 1
  const earlier = new Map<number, UsagePoint>()
  for (let day = start; day < cutoff && day <= end; day = localDay(day, 1)) {
    earlier.set(day, emptyPoint(day))
  }
  for (const row of history) {
    const entry = earlier.get(localDay(row.created_at))
    if (entry) addQuota(entry, row)
  }
  return [...earlier.values(), ...live]
}

export function previousTotal(
  days: UsagePoint[],
  length: number,
  metric: 'tokens' | 'requests'
) {
  if (days.length < 2 * length) return null
  return days
    .slice(-length * 2, -length)
    .reduce((sum, point) => sum + point[metric], 0)
}
