import type { TFunction } from 'i18next'

import { CHANNEL_STATUS } from '@/features/channels/constants'

import type {
  DispatchChannel,
  DispatchPolicy,
  DispatchStatus,
} from './dispatch-api'
import { isDispatchBlocked } from './dispatch-status'
import type { ChannelMonitorChannelStats } from './types'

export type ChannelState = 'enabled' | 'manual' | 'auto' | 'blocked' | 'unknown'
export type ChannelFilters = {
  channelGroup?: string
  channelSearch?: string
  channelState?: ChannelState | 'configured' | 'all'
  channelPage?: number
  channelEdit?: number
}
export type ChannelMonitorRow = Pick<
  ChannelMonitorChannelStats,
  'channel_id' | 'dispatch_mode'
>
export type ChannelRow = {
  channel: DispatchChannel
  groups: string[]
  state: ChannelState
  configured: boolean
  reason?: string
  missing: boolean
}

export function channelStateLabels(t: TFunction) {
  return {
    enabled: t('Enabled'),
    manual: t('Manually stopped'),
    auto: t('Auto disabled'),
    blocked: t('Traffic blocked'),
    unknown: t('Unknown'),
  }
}

export function channelBlockLabel(reason: string | undefined, t: TFunction) {
  switch (reason) {
    case 'manual_fuse':
      return t('Manual fuse')
    case 'manual_block':
      return t('Manual traffic block')
    case 'rate_limit_429':
      return t('429 rate limit')
    case 'balance_insufficient':
      return t('Insufficient balance')
    case 'priority_blocked':
      return t('Priority blocked')
    case 'price_guard':
      return t('Upstream price protection')
    case 'cooldown':
      return t('Cooling down')
    case 'matched_block':
      return t('Matched block')
    case 'slow_block':
      return t('Slow block')
    case 'empty_circuit':
      return t('Empty response circuit')
    case 'request_error_circuit':
      return t('Request error circuit')
    case 'standby_blocked':
      return t('Standby blocked')
    case 'shared_state_unavailable':
      return t('Unavailable')
    default:
      return ''
  }
}

export function dispatchChannelGroups(group: string) {
  return [
    ...new Set(
      group
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean)
    ),
  ]
}

export function channelRows(
  channels: DispatchChannel[],
  saved: DispatchPolicy,
  live: DispatchStatus | undefined,
  monitored: ChannelMonitorRow[] | undefined,
  selectedGroup?: string
): ChannelRow[] {
  const modes = new Map(monitored?.map((c) => [c.channel_id, c.dispatch_mode]))
  const holds = new Set(
    live?.rates?.filter((rate) => rate.blocked).map((rate) => rate.channel_id)
  )
  const scope = new Set(saved.groups)
  return channels.map((channel): ChannelRow => {
    const groups = dispatchChannelGroups(channel.group)
    const row = { channel, groups, missing: false, configured: false }
    if (channel.status === CHANNEL_STATUS.MANUAL_DISABLED) {
      return { ...row, state: 'manual' }
    }
    if (channel.status === CHANNEL_STATUS.AUTO_DISABLED) {
      return { ...row, state: 'auto' }
    }
    const mode = modes.get(channel.id)
    // Channel settings refresh more frequently than the monitor. An old
    // administrative block must not linger after a channel is re-enabled.
    const staleBlock =
      channel.traffic_blocked === false &&
      (mode === 'manual_block' ||
        mode === 'automatic_block' ||
        mode === 'excluded' ||
        mode === 'manual_fuse' ||
        mode === 'balance_insufficient' ||
        mode === 'rate_limit_429')
    const monitorBlocked = !staleBlock && isDispatchBlocked(mode)
    if (
      channel.traffic_blocked ||
      (channel.priority ?? 0) < 0 ||
      monitorBlocked
    ) {
      const priority = (channel.priority ?? 0) < 0 || mode === 'excluded'
      const monitorReason = monitorBlocked ? mode : undefined
      const reason =
        channel.block_reason ?? (priority ? 'priority_blocked' : monitorReason)
      return { ...row, state: 'blocked', reason }
    }
    // Only the saved policy can block live traffic. A group-scoped hold
    // must never turn an unaffected group into a blocked channel.
    const inScope =
      !scope.size ||
      (selectedGroup
        ? groups.includes(selectedGroup) && scope.has(selectedGroup)
        : groups.some((g) => scope.has(g)))
    if (saved.enabled && inScope) {
      const capacity = live?.capacity?.[channel.id]
      if (holds.has(channel.id)) {
        return { ...row, state: 'blocked', reason: 'price_guard' }
      }
      if (capacity?.state_available === false) {
        return { ...row, state: 'unknown', reason: 'shared_state_unavailable' }
      }
      if (
        capacity?.cooldown_until &&
        capacity.cooldown_until * 1000 > Date.now()
      ) {
        return { ...row, state: 'blocked', reason: 'cooldown' }
      }
    }
    return {
      ...row,
      // Eligible channels inherit neutral limits even before an operator
      // saves an override or after they reset one.
      configured: inScope && channel.status === CHANNEL_STATUS.ENABLED,
      state: channel.status === CHANNEL_STATUS.ENABLED ? 'enabled' : 'unknown',
    }
  })
}
