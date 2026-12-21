import { useQuery } from '@tanstack/react-query'

import { getOverviewBuckets, getUserQuotaDates } from '@/features/dashboard/api'
import { localDay } from '@/features/dashboard/lib/overview-usage'
import { getSelf } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { type AuthUser, useAuthStore } from '@/stores/auth-store'

const overviewRefresh = {
  refetchInterval: 30_000,
  refetchOnWindowFocus: 'always',
  refetchOnMount: 'always',
} as const

export function useOverviewAccount() {
  const sessionUser = useAuthStore((state) => state.auth.user)
  const id = sessionUser?.id
  const query = useQuery({
    ...overviewRefresh,
    queryKey: ['dashboard', 'overview', 'account', id],
    enabled: !!id,
    queryFn: async (): Promise<AuthUser> => {
      const response = requireServerSuccess(await getSelf())
      if (!response.data || response.data.id !== id) {
        throw new Error('Unexpected account in dashboard response')
      }
      return response.data
    },
  })
  return query.data ?? sessionUser
}

export function useOverviewUsage(id: number | undefined, days: number) {
  return useQuery({
    ...overviewRefresh,
    queryKey: ['dashboard', 'overview', 'usage', id, days],
    enabled: !!id,
    queryFn: async () => {
      const end = Math.floor(Date.now() / 1000)
      const start = localDay(end, 1 - days)
      const response = requireServerSuccess(
        await getUserQuotaDates({
          start_timestamp: start,
          end_timestamp: end,
          default_time: 'hour',
        })
      )
      return { start, end, rows: response.data ?? [] }
    },
  })
}

export function useOverviewHistory(
  id: number | undefined,
  end: number,
  limit: number,
  period: number
) {
  const today = localDay(end)
  const start = localDay(today, 1 - Math.min(365, limit))
  // Yesterday and earlier are stable across the short refresh interval and
  // range changes. The current period is always overlaid from /data/self.
  const query = useQuery({
    queryKey: ['dashboard', 'overview', 'history', id, start, today],
    enabled: !!id && end > 0 && limit > period,
    queryFn: () => getOverviewBuckets('activity', start, today - 1),
    staleTime: 30 * 60_000,
    retry: false,
  })
  return { start, query }
}

export function useOverviewTokenBreakdown(
  id: number | undefined,
  start: number,
  active: boolean
) {
  return useQuery({
    queryKey: ['dashboard', 'overview', 'token-breakdown', id, start],
    enabled: !!id && start > 0 && active,
    queryFn: () =>
      getOverviewBuckets(
        'token-breakdown',
        start,
        Math.floor(Date.now() / 1000)
      ),
    staleTime: 60_000,
    retry: false,
  })
}
