import { useQuery } from '@tanstack/react-query'
import { getChannelMonitorStatus } from '@/features/channel-monitor/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export function useOperationsHealth(refresh = true) {
  return useQuery({
    queryKey: ['operations-overview', 'channels'],
    queryFn: async () =>
      requireServerSuccess(await getChannelMonitorStatus({ window: '24h' })),
    refetchInterval: refresh ? 30000 : false,
  })
}
