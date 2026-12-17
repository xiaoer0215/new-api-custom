import { useMemo } from 'react'

import type { PricingHistoryMarker } from '../lib/model-history'

export type PriceChange = PricingHistoryMarker & {
  previous?: unknown
  current?: unknown
}

export function usePriceActivity(priceHistory: PriceChange[]) {
  const historyRows = useMemo(() => {
    const legacyFields: Record<string, string> = {
      ModelPrice: 'Per request',
      ModelRatio: 'Input',
      CompletionRatio: 'Output',
      CacheRatio: 'Cache',
      CreateCacheRatio: 'Cache write',
      ImageRatio: 'Image',
      AudioRatio: 'Audio input',
      AudioCompletionRatio: 'Audio output',
    }
    const rows: Array<{
      item: (typeof priceHistory)[number]
      field: string
      previous: unknown
      current: unknown
    }> = []

    for (const item of priceHistory) {
      const previous = item.previous
      const current = item.current
      const previousRecord =
        previous && typeof previous === 'object'
          ? (previous as Record<string, unknown>)
          : null
      const currentRecord =
        current && typeof current === 'object'
          ? (current as Record<string, unknown>)
          : null
      if (!previousRecord && !currentRecord) {
        rows.push({ item, field: item.field, previous, current })
        continue
      }

      const keys = [
        ...new Set([
          ...Object.keys(previousRecord || {}),
          ...Object.keys(currentRecord || {}),
        ]),
      ].filter(
        (key) =>
          legacyFields[key] &&
          String(previousRecord?.[key] ?? '') !==
            String(currentRecord?.[key] ?? '')
      )
      for (const key of keys) {
        rows.push({
          item,
          field: legacyFields[key] || key,
          previous: previousRecord?.[key],
          current: currentRecord?.[key],
        })
      }
    }
    return rows
  }, [priceHistory])

  // `Model` is an internal marker used by the announcement ticker to detect
  // first-time model pricing. It is not itself a billable price dimension.
  const visibleHistoryRows = useMemo(
    () => historyRows.filter((row) => row.field !== 'Model'),
    [historyRows]
  )

  const historyGroups = useMemo(() => {
    const groups: Array<{
      key: string
      timestamp: string
      firstTimestamp: number
      rows: typeof historyRows
    }> = []
    for (const row of visibleHistoryRows) {
      const at = new Date(row.item.at).getTime()
      const group = groups.find(
        (candidate) => Math.abs(candidate.firstTimestamp - at) <= 60 * 60 * 1000
      )
      if (group) {
        group.rows.push(row)
        if (at > new Date(group.timestamp).getTime()) {
          group.timestamp = row.item.at
        }
        if (at < group.firstTimestamp) {
          group.firstTimestamp = at
        }
      } else {
        groups.push({
          key: `event:${row.item.kind}:${row.item.name}:${row.item.at}`,
          timestamp: row.item.at,
          firstTimestamp: at,
          rows: [row],
        })
      }
    }
    return groups.sort(
      (left, right) =>
        new Date(right.timestamp).getTime() - new Date(left.timestamp).getTime()
    )
  }, [visibleHistoryRows])
  return { historyRows, visibleHistoryRows, historyGroups }
}
