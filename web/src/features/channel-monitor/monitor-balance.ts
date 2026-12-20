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

type BalanceChannelRow = {
  channel_id: number
  channel_status?: number
  dispatch_mode?: string
  config_priority?: number
  effective_priority?: number
  manual_fused?: boolean
}

const balanceExcludedDispatchModes = new Set([
  'manual_block',
  'automatic_block',
  'excluded',
  'matched_block',
  'balance_insufficient',
  'rate_limit_429',
  'manual_fuse',
  'slow_block',
  'standby_blocked',
  'empty_circuit',
])

/** Balance snapshots are only meaningful for channels that can receive traffic. */
export function isMonitorBalanceEligible(row: BalanceChannelRow) {
  if (row.channel_status != null && Number(row.channel_status) !== 1) {
    return false
  }
  if (row.manual_fused) return false
  if (balanceExcludedDispatchModes.has(row.dispatch_mode ?? '')) return false
  if (Number(row.config_priority) < 0 || Number(row.effective_priority) < 0) {
    return false
  }
  return true
}

export function sortMonitorChannelsByBalance<T extends BalanceChannelRow>(
  rows: T[],
  accounts: ReadonlyMap<number, UpstreamAccount>,
  direction: MonitorBalanceSort
): T[] {
  if (direction === 'default') return [...rows]
  return [...rows].sort((a, b) => {
    const eligibleLeft = isMonitorBalanceEligible(a)
    const eligibleRight = isMonitorBalanceEligible(b)
    if (!eligibleLeft) return eligibleRight ? 1 : 0
    if (!eligibleRight) return -1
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
