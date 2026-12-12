import { useQuery } from '@tanstack/react-query'

import { qualityData } from '@/features/channel-monitor/api'
import type { Channel } from '@/features/channels/types'
import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { useAuthStore } from '@/stores/auth-store'

export type Audit = {
  channel_id: number
  model: string
  detected_model?: string
  reason?: string
  status: 'running' | 'submitting' | 'passed' | 'degraded' | 'unknown'
  created_at: number
}

export function useChanshuiAudits(channels: Channel[]) {
  const user = useAuthStore((state) => state.auth.user)
  const ids = channels.map((channel) => channel.id).join(',')
  return useQuery({
    queryKey: ['chanshui-audits', user?.id, ids],
    queryFn: () => qualityData<Audit[]>(`chanshui?channels=${ids}`),
    enabled:
      Boolean(ids) &&
      hasPermission(
        user,
        ADMIN_PERMISSION_RESOURCES.CHANNEL,
        ADMIN_PERMISSION_ACTIONS.READ
      ),
    refetchInterval: (query) =>
      query.state.data?.some(
        (audit) => audit.status === 'running' || audit.status === 'submitting'
      )
        ? 10_000
        : 60_000,
  })
}
