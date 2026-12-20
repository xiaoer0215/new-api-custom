import { useQuery, useQueryClient } from '@tanstack/react-query'

import { handleUpdateChannelBalance } from '@/features/channels/lib/channel-actions'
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

import { monitorRefresh } from './refresh'

export function useMonitorBalances() {
  const user = useAuthStore((s) => s.auth.user)
  const allowed = hasPermission(
    user,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.READ
  )
  const client = useQueryClient()
  const canUpdate =
    allowed &&
    hasPermission(
      user,
      ADMIN_PERMISSION_RESOURCES.CHANNEL,
      ADMIN_PERMISSION_ACTIONS.OPERATE
    )
  const system = useQuery(statusQueryOptions)
  const enabled = system.data?.upstream_monitor_enabled === true
  const active = allowed && Boolean(system.data)
  const query = useQuery({
    queryKey: ['upstream-monitor', enabled],
    queryFn: () => getMonitor(enabled),
    enabled: active,
    retry: false,
    ...monitorRefresh,
    select: (result) => result.accounts,
  })
  return {
    allowed,
    accounts: new Map((active ? (query.data ?? []) : []).map((a) => [a.id, a])),
    error: active && query.isError,
    refresh: active ? query.refetch : undefined,
    refreshChannel:
      active && canUpdate
        ? async (id: number) => {
            await handleUpdateChannelBalance(id, client)
            await client.invalidateQueries({ queryKey: ['upstream-monitor'] })
          }
        : undefined,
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

export type MonitorBalanceSort = 'default' | 'asc' | 'desc'

export function sortMonitorChannelsByBalance<T extends { channel_id: number }>(
  rows: T[],
  accounts: ReadonlyMap<number, UpstreamAccount>,
  direction: MonitorBalanceSort
): T[] {
  if (direction === 'default') return [...rows]
  return [...rows].sort((a, b) => {
    const left = accounts.get(a.channel_id)
    const right = accounts.get(b.channel_id)
    const hasLeft = left != null && hasMonitorBalance(left)
    const hasRight = right != null && hasMonitorBalance(right)
    if (!hasLeft) return hasRight ? 1 : 0
    if (!hasRight) return -1
    const difference = Number(left.amount) - Number(right.amount)
    return direction === 'asc' ? difference : -difference
  })
}

export function formatMonitorBalance(
  value: number,
  unit: string,
  locale?: string,
  compact = true
) {
  if (compact && Math.abs(value) >= 999.99995 && Number.isFinite(value)) {
    const suffixes = ['', 'K', 'M', 'B', 'T', 'P', 'E']
    let scaled = value
    let index = 0
    while (
      Math.abs(Number(scaled.toPrecision(3))) >= 1000 &&
      index < suffixes.length - 1
    ) {
      scaled /= 1000
      index++
    }
    const text =
      scaled.toLocaleString(locale, { maximumSignificantDigits: 3 }) +
      suffixes[index]
    return unit === 'USD' ? `$${text}` : `${text} ${unit}`
  }
  const number = value.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })
  return unit === 'USD' ? `$${number}` : `${number} ${unit}`
}
