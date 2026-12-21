/*
Copyright (C) 2023-2026 QuantumNous
*/
import type { QuotaDataItem } from '@/features/dashboard/types'
import dayjs from '@/lib/dayjs'

export function logRangePreset(start: Date, end: Date, now = new Date()) {
  const first = dayjs(start)
  const last = dayjs(end)
  if (!last.isSame(now, 'day')) return undefined
  const hours = last.diff(first, 'second') / 3600
  if (hours === 1) return '1h'
  if (hours === 24) return '24h'
  if (!first.isSame(first.startOf('day'), 'second')) return undefined
  if (!last.isSame(last.endOf('day'), 'second')) return undefined
  if (first.isSame(now, 'day')) return 'today'
  const days = last.startOf('day').diff(first, 'day') + 1
  if (days === 7) return '7d'
  if (days === 30) return '30d'
  return undefined
}

export function accountRemaining(quota?: number, used?: number) {
  if (
    quota == null ||
    used == null ||
    !Number.isFinite(quota) ||
    !Number.isFinite(used)
  ) {
    return null
  }
  const total = Math.max(0, quota) + Math.max(0, used)
  if (!total) return null
  return Math.min(100, (Math.max(0, quota) / total) * 100)
}

// The logs API matches the whole model name unless the user supplies %.
function matchesModelFilter(name: string, pattern: string[]) {
  const value = name.toLowerCase()
  if (pattern.length === 1) return value === pattern[0]
  const first = pattern[0]
  const last = pattern.at(-1) ?? ''
  if (!value.startsWith(first) || !value.endsWith(last)) return false
  let offset = first.length
  for (let i = 1; i < pattern.length - 1; i++) {
    const match = value.indexOf(pattern[i], offset)
    if (match === -1) return false
    offset = match + pattern[i].length
  }
  return offset <= value.length - last.length
}

export function usageSummary(
  rows: QuotaDataItem[],
  model?: string,
  resolution: 'hour' | 'day' = 'hour'
) {
  const periods = new Map<
    number,
    { at: number; quota: number; count: number; tokens: number }
  >()
  const costs = new Map<string, number>()
  const pattern = model ? model.toLowerCase().split('%') : null
  let total = 0
  let requests = 0
  for (const row of rows) {
    if (pattern && !matchesModelFilter(row.model_name ?? '', pattern)) {
      continue
    }
    const name = row.model_name || '—'
    const cost = Math.max(0, Number(row.quota) || 0)
    total += cost
    requests += Number(row.count) || 0
    costs.set(name, (costs.get(name) || 0) + cost)
    const stamp = Number(row.created_at)
    if (!Number.isFinite(stamp) || stamp <= 0) continue
    const at =
      resolution === 'day'
        ? new Date(stamp * 1000).setHours(0, 0, 0, 0) / 1000
        : stamp
    if (!Number.isFinite(at)) continue
    const bucket = periods.get(at) || { at, quota: 0, count: 0, tokens: 0 }
    bucket.quota += cost
    bucket.count += Number(row.count) || 0
    bucket.tokens += Number(row.token_used) || 0
    periods.set(at, bucket)
  }
  return {
    requests,
    points: [...periods.values()].sort((a, b) => a.at - b.at),
    models: Array.from(costs, ([name, cost]) => ({
      name,
      cost,
      percent: total > 0 ? (100 * cost) / total : 0,
    }))
      .filter((m) => m.cost > 0)
      .sort((a, b) => b.cost - a.cost),
  }
}
