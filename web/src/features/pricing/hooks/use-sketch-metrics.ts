import { useQuery } from '@tanstack/react-query'

import { getPerfMetricsSummary } from '@/features/performance-metrics/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export const availabilityHistoryHours = 7 * 24

export function useAvailabilityHistory(group?: string, enabled = true) {
  return useQuery({
    queryKey: ['pricing-availability-history', availabilityHistoryHours, group],
    enabled,
    queryFn: async () =>
      requireServerSuccess(
        await getPerfMetricsSummary(availabilityHistoryHours, undefined, group)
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
  const metrics = new Map(
    ((enabled && data?.data.models) || []).map((m) => [m.model_name, m])
  )
  if (!enabled) return metrics
  for (const model of history.data?.data.models ?? []) {
    const today = metrics.get(model.model_name)
    metrics.set(model.model_name, {
      ...(today ?? { ...model, request_count: 0 }),
      recent_success_series: model.recent_success_series,
    })
  }
  return metrics
}
