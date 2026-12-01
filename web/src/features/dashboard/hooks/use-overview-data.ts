import { useQuery } from '@tanstack/react-query'

import { getUserQuotaDates } from '@/features/dashboard/api'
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
      const now = new Date()
      const firstDay = new Date(now)
      firstDay.setDate(firstDay.getDate() - days + 1)
      firstDay.setHours(0, 0, 0, 0)
      const start = Math.floor(firstDay.getTime() / 1000)
      const end = Math.floor(now.getTime() / 1000)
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
