import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { getPerfMetricsSummary } from '@/features/performance-metrics/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export const availabilityHistoryHours = 7 * 24

export function useAvailabilityHistory(group?: string, enabled = true) {
  return useQuery({
    queryKey: ['pricing-availability-history', availabilityHistoryHours, group],
    enabled,
    queryFn: async () =>
      requireServerSuccess(
        await getPerfMetricsSummary(
          availabilityHistoryHours,
          undefined,
          group,
          true
        )
      ),
    staleTime: 60_000,
    refetchInterval: 60_000,
  })
}

export function useSketchMetrics(group: string | undefined, enabled: boolean) {
  const history = useAvailabilityHistory(group, enabled)
  const { data } = useQuery({
    queryKey: ['pricing-availability-summary', 24, group],
    enabled,
    queryFn: async () =>
      requireServerSuccess(await getPerfMetricsSummary(24, undefined, group)),
    staleTime: 60000,
    refetchInterval: 60_000,
    retry: false,
  })
  const historicalModels = history.data?.data.models
  const lastActive = history.data?.data.last_active_hour
  return useMemo(() => {
    const metrics = new Map(
      ((enabled && data?.data.models) || []).map((m) => [m.model_name, m])
    )
    if (!enabled) return metrics
    for (const [name, point] of Object.entries(lastActive ?? {})) {
      if (!metrics.has(name)) {
        metrics.set(name, {
          model_name: name,
          request_count: 0,
          avg_latency_ms: 0,
          avg_tps: 0,
          success_rate: point.success_rate,
          recent_success_series: [point],
        })
      }
    }
    for (const model of historicalModels ?? []) {
      const today = metrics.get(model.model_name)
      metrics.set(model.model_name, {
        ...(today ?? { ...model, request_count: 0 }),
        recent_success_series:
          model.recent_success_series ?? today?.recent_success_series,
      })
    }
    return metrics
  }, [data, enabled, historicalModels, lastActive])
}
