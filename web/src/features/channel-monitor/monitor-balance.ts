import { useQuery } from '@tanstack/react-query'

import {
  getMonitor,
  type UpstreamAccount,
} from '@/features/operations/upstream-data'
import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { statusQueryOptions } from '@/lib/status-query'
import { useAuthStore } from '@/stores/auth-store'

export function useMonitorBalances() {
  const user = useAuthStore((s) => s.auth.user)
  const allowed = hasPermission(
    user,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.READ
  )
  const system = useQuery(statusQueryOptions)
  const enabled = system.data?.upstream_monitor_enabled === true
  const active = allowed && Boolean(system.data)
  const query = useQuery({
    queryKey: ['upstream-monitor', enabled],
    queryFn: () => getMonitor(enabled),
    enabled: active,
    retry: false,
    staleTime: 30000,
    refetchInterval: 60000,
    select: (result) => result.accounts,
  })
  return {
    allowed,
    accounts: new Map((active ? (query.data ?? []) : []).map((a) => [a.id, a])),
    error: active && query.isError,
    refresh: active ? query.refetch : undefined,
  }
}

export function hasMonitorBalance(account: UpstreamAccount) {
  return (
    account.read_at > 0 &&
    !account.unlimited &&
    account.status !== 'failed' &&
    account.status !== 'unsupported' &&
    account.amount != null &&
    Number.isFinite(account.amount)
  )
}

export function formatMonitorBalance(
  value: number,
  unit: string,
  locale?: string
) {
  const number = value.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })
  return unit === 'USD' ? `$${number}` : `${number} ${unit}`
}
