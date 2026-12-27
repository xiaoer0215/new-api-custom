import { useQuery, useQueryClient } from '@tanstack/react-query'

import { fetchLedger, type Ledger } from './api'

export function useCostMarginLedger(
  start: number,
  end: number,
  enabled = true
) {
  const queryClient = useQueryClient()
  const queryKey = ['cost-margin', start, end] as const

  return useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      fetchLedger(start, end, signal, (partial) => {
        const current = queryClient.getQueryData<Ledger>(queryKey)
        if (current && !current.hasMore) return
        queryClient.setQueryData(queryKey, partial)
      }),
    // Partial snapshots must be resumed immediately after a route change or
    // failed page. Complete ledgers can stay fresh briefly to avoid duplicate
    // work when the user returns to the same reporting period.
    staleTime: (query) => (query.state.data?.hasMore ? 0 : 30_000),
    // Closed periods only need a manual refresh. Poll a live period more
    // frequently while recent calls are awaiting their upstream bills.
    refetchInterval: (query) => {
      const now = Date.now() / 1000
      if (
        end <= now ||
        !query.state.data ||
        query.state.data.hasMore ||
        query.state.status === 'error'
      ) {
        return false
      }
      const pending = query.state.data.items.some(
        (row) =>
          row.created_at >= now - 120 && row.cost === null && !row.cost_batch
      )
      return pending ? 5_000 : 15_000
    },
    refetchIntervalInBackground: false,
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
  })
}
