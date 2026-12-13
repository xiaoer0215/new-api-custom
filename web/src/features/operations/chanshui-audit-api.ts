import { useQuery } from '@tanstack/react-query'

import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

export type Schedule = {
  enabled: boolean
  interval_hours: number
  plans:
    | {
        channel_id: number
        name: string
        group_names: string
        model: string
      }[]
    | null
}
export function useChanshuiPlans() {
  const owner = useAuthStore((s) => s.auth.user?.id)
  return useQuery({
    queryKey: ['chanshui-plans', owner],
    refetchInterval: 15000,
    queryFn: async () =>
      requireServerSuccess(
        (await api.get('/api/channel/quality/chanshui-plans')).data
      ).data as Schedule,
  })
}

export type Audit = {
  id: number
  channel_id: number
  model: string
  detected_model?: string
  reason?: string
  status: 'running' | 'submitting' | 'passed' | 'degraded' | 'unknown'
  created_at: number
}

export type AuditChannel = {
  id: number
  name: string
  group_names: string
  status: number
  degraded: number
  completed: number
  recent: Audit[] | null
}
export function useChanshuiAudits() {
  const user = useAuthStore((state) => state.auth.user)
  return useQuery({
    queryKey: ['chanshui-audits', user?.id, 'overview'],
    queryFn: async () => {
      const response = await api.get('/api/channel/quality/chanshui-history', {
        params: { overview: 1 },
      })
      const rows = requireServerSuccess(response.data).data
      if (!Array.isArray(rows)) {
        throw new Error('Invalid channel audit overview')
      }
      return rows as AuditChannel[]
    },
    enabled: hasPermission(
      user,
      ADMIN_PERMISSION_RESOURCES.CHANNEL,
      ADMIN_PERMISSION_ACTIONS.READ
    ),
    refetchInterval: 15000,
  })
}
