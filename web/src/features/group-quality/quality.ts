/*
Copyright (C) 2023-2026 QuantumNous
*/
import z from 'zod'

export const qualitySearch = z.object({
  display: z.enum(['list', 'cards']).optional().catch(undefined),
  hours: z
    .union([z.literal(12), z.literal(24), z.literal(48)])
    .optional()
    .catch(undefined),
  filter: z
    .enum(['pass', 'degraded', 'unknown', 'idle'])
    .optional()
    .catch(undefined),
  q: z.string().max(150).optional().catch(undefined),
  // "group" belongs to the detail dialog, including older bookmarked links.
  scope: z.string().min(1).optional().catch(undefined),
  group: z.string().optional().catch(undefined),
  channel: z.string().max(128).optional().catch(undefined),
  age: z.number().int().min(0).max(47).optional().catch(undefined),
  run: z.number().int().positive().optional().catch(undefined),
  sort: z.enum(['rate', 'bad', '-rate', '-bad']).optional().catch(undefined),
})
export type Search = z.infer<typeof qualitySearch>
export type Change = (patch: Partial<Search>, replace?: boolean) => void
export type Result = 'pass' | 'degraded' | 'unknown' | 'idle'
export type Run = {
  id: number
  channel_key?: string
  channel_number?: number
  channel_models?: number
  recorded: number
  status: string
  has_svg: boolean
  criteria?: Record<string, { grade: string }> | null
  candy?: { status: string }
}
export type Group = { key: string; name: string; models: number; runs: Run[] }
export type Snapshot = { now: number; groups: Group[] }
export function verdict(run: Run): Result {
  if (run.status === 'pass' || run.status === 'degraded') return run.status
  return 'unknown'
}
export function countResults(runs: Run[]) {
  let good = 0,
    bad = 0,
    unknown = 0
  for (const run of runs) {
    if (run.status === 'pass') good++
    else if (run.status === 'degraded') bad++
    else unknown++
  }
  const valid = good + bad
  return { good, bad, unknown, valid, rate: valid ? good / valid : null }
}
type Channel = Group & { channel: string; number: number }

function groupChannels(group: Group) {
  const channels = new Map<string, Channel>()
  for (const run of group.runs ?? []) {
    // Older servers delivered a single combined timeline per group.
    const key = run.channel_key ?? ''
    let channel = channels.get(key)
    if (!channel) {
      channel = {
        ...group,
        channel: key,
        number: run.channel_number ?? 1,
        models: run.channel_models ?? group.models,
        runs: [],
      }
      channels.set(key, channel)
    }
    channel.runs.push(run)
  }
  if (!channels.size) return [{ ...group, channel: '', number: 1, runs: [] }]
  return [...channels.values()].sort((a, b) => a.number - b.number)
}

export function aggregate(snapshot: Snapshot, period: number, scope?: string) {
  const seen = new Map<number, Run>()
  const groups = scope
    ? snapshot.groups.filter((group) => group.key === scope)
    : snapshot.groups
  const rows = groups.flatMap(groupChannels).map((group) => {
    const buckets = Array.from({ length: period }, (): Run[] => [])
    const ids = new Set<number>()
    for (const run of group.runs ?? []) {
      const age = Math.floor((snapshot.now - run.recorded) / 3600)
      if (age < 0 || age >= period || ids.has(run.id)) continue
      ids.add(run.id)
      seen.set(run.id, run)
      buckets[period - age - 1].push(run)
    }
    const hours = buckets.map((runs, index) => {
      runs.sort((a, b) => b.recorded - a.recorded || b.id - a.id)
      const counts = countResults(runs)
      let result: Result = 'idle'
      if (counts.bad) result = 'degraded'
      else if (counts.good) result = 'pass'
      else if (counts.unknown) result = 'unknown'
      const matching = runs.filter((r) => verdict(r) === result)
      const sample = matching.find((r) => r.has_svg) ?? matching[0]
      const age = period - index - 1
      return {
        age,
        runs,
        result,
        sample,
        counts,
        end: snapshot.now - age * 3600,
      }
    })
    const current = hours[period - 1]
    // An incomplete probe must not replace the most recent verdict on the card.
    const newestFirst = [...hours].reverse()
    const latest =
      newestFirst.find((h) => h.counts.valid > 0) ??
      newestFirst.find((h) => h.runs.length > 0) ??
      current
    return {
      ...group,
      hours,
      current,
      latest,
      counts: countResults(buckets.flat()),
    }
  })
  return {
    rows,
    groups: groups.length,
    totals: countResults([...seen.values()]),
  }
}
export type Row = ReturnType<typeof aggregate>['rows'][number]
export type Hour = Row['hours'][number]

export function selectedChannel(rows: Row[], search: Search) {
  if (!search.group) return undefined
  return rows.find((row) => {
    if (row.key !== search.group) return false
    if (search.channel) return row.channel === search.channel
    // Old bookmarks only carried a group and a run ID.
    return !search.run || row.runs.some((run) => run.id === search.run)
  })
}

export function selectGroups(rows: Row[], search: Search) {
  const q = search.q?.toLowerCase().trim()
  const result = rows.filter(
    (g) =>
      (!search.filter || g.latest.result === search.filter) &&
      (!q || [g.name, g.key].some((value) => value.toLowerCase().includes(q)))
  )
  const sort = search.sort
  if (sort) {
    const key = sort.endsWith('rate') ? 'rate' : 'bad'
    result.sort((a, b) => {
      const x = a.counts[key],
        y = b.counts[key]
      if (x === y) return 0
      if (x === null) return 1
      if (y === null) return -1
      return (sort.startsWith('-') ? 1 : -1) * (x - y)
    })
  }
  return result
}
export function findSelection(group: Row, search: Search) {
  if (search.run) {
    const hour = group.hours.find((h) =>
      h.runs.some((r) => r.id === search.run)
    )
    if (!hour) return undefined
    return { hour, run: hour.runs.find((r) => r.id === search.run) }
  }
  const hour = group.hours.find((h) => h.age === search.age) ?? group.latest
  return { hour, run: hour.sample }
}
