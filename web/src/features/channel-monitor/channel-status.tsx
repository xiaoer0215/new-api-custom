import { Badge } from '@/components/ui/badge'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'

import { isDispatchBlocked } from './dispatch-status'
import { tones, successRateColors } from './status-colors'
import type { ChannelMonitorChannelStats } from './types'

type Tone = keyof typeof tones
type StatusProps = {
  item: ChannelMonitorChannelStats
  t: (key: string) => string
}

const badgeVariants = {
  healthy: 'success',
  warning: 'warning',
  danger: 'destructive',
  muted: 'default',
  info: 'info',
  secondary: 'default',
} as const

export function ChannelTag({
  label,
  tone,
  detail,
}: {
  label: string
  tone: Tone
  detail?: string
}) {
  return (
    <Badge
      variant={badgeVariants[tone]}
      className={`max-w-full min-w-0 px-1.5 align-middle text-xs font-medium ${tone === 'secondary' ? 'bg-violet-500/10' : ''} ${tones[tone]}`}
      title={detail || label}
    >
      <span className='truncate'>{label}</span>
    </Badge>
  )
}

export function SuccessRate({
  value,
  total,
  summary = false,
}: {
  value?: number
  total?: number
  summary?: boolean
}) {
  const hasData = Number(total) > 0 && Number.isFinite(value)
  const rate = hasData ? Math.max(0, Math.min(100, Number(value))) : 0
  const label = hasData ? `${rate.toFixed(1)}%` : '—'
  const color = successRateColors(rate)
  return (
    <span
      className={`inline-flex max-w-full items-center gap-2 align-middle font-medium tabular-nums ${hasData ? color.text : tones.muted}`}
    >
      {summary ? (
        <strong className='text-xl font-semibold'>{label}</strong>
      ) : (
        <span className={hasData ? 'min-w-[6ch] text-end' : undefined}>
          {label}
        </span>
      )}
      {hasData && (
        <span
          aria-hidden
          className={`overflow-hidden rounded-full bg-current/12 ${summary ? 'h-1.5 w-16' : 'h-[5px] w-12'}`}
        >
          <span
            className={`block h-full rounded-full ${color.fill}`}
            style={{ width: `${rate}%` }}
          />
        </span>
      )}
    </span>
  )
}

type ModelPauseStats = Partial<
  Pick<ChannelMonitorChannelStats, 'dispatch_mode' | 'paused_models'>
>

function modelPauseTag(item: ModelPauseStats, t: StatusProps['t']) {
  const paused = item.dispatch_mode === 'request_error_circuit'
  if (
    !paused &&
    (!item.paused_models?.length || isDispatchBlocked(item.dispatch_mode))
  ) {
    return null
  }
  const reason = t('Paused due to an upstream error')
  const label = paused ? t('Paused') : t('Partially paused')
  const models = item.paused_models
  if (!models?.length) {
    return <ChannelTag label={label} detail={reason} tone='danger' />
  }
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        onClick={(event) => event.stopPropagation()}
        className='focus-visible:ring-ring inline-flex min-h-6 max-w-full min-w-0 cursor-pointer items-center justify-center rounded-md align-middle focus-visible:ring-2'
      >
        <Badge
          variant={paused ? 'destructive' : 'warning'}
          className='h-auto max-w-full min-w-0 px-1.5 py-0.5 text-center text-xs leading-4 [overflow-wrap:anywhere] whitespace-normal'
        >
          <span>{label}</span>
        </Badge>
      </PopoverTrigger>
      <PopoverContent
        className='max-w-[calc(100vw-2rem)] gap-2 p-3'
        onClick={(event) => event.stopPropagation()}
      >
        <PopoverTitle>{reason}</PopoverTitle>
        <ul className='max-h-48 space-y-1 overflow-y-auto text-xs'>
          {models.map((model) => (
            <li
              key={model}
              className='bg-muted rounded-sm px-1.5 py-1 [overflow-wrap:anywhere]'
            >
              {model}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

type HealthStats = ModelPauseStats &
  Pick<
    ChannelMonitorChannelStats,
    'channel_status' | 'status' | 'total_count' | 'success_rate'
  > &
  Partial<
    Pick<
      ChannelMonitorChannelStats,
      'recent_total_count' | 'recent_success_rate'
    >
  >

export function HealthBadge({
  item,
  t,
}: {
  item: HealthStats
  t: StatusProps['t']
}) {
  const total = Number(item.recent_total_count ?? item.total_count ?? 0)
  const rate =
    total > 0
      ? Number(item.recent_success_rate ?? item.success_rate ?? 0)
      : Number(item.success_rate ?? 100)
  const backendFailure = item.status === 'red' && item.channel_status === 1
  const excluded =
    item.channel_status === 2 ||
    item.channel_status === 3 ||
    ['manual_block', 'automatic_block', 'excluded'].includes(
      item.dispatch_mode ?? ''
    )
  if (excluded) {
    return <ChannelTag label={t('Excluded')} tone='danger' />
  }
  const pauseTag = modelPauseTag(item, t)
  if (pauseTag) return pauseTag
  if (item.dispatch_mode === 'rate_limit_429') {
    return <ChannelTag label={t('Warning')} tone='warning' />
  }
  if (isDispatchBlocked(item.dispatch_mode)) {
    return <ChannelTag label={t('Abnormal')} tone='danger' />
  }
  if (total <= 0 && !backendFailure) {
    return <ChannelTag label={t('No data')} tone='muted' />
  }
  if (rate < 60 || backendFailure) {
    return <ChannelTag label={t('Abnormal')} tone='danger' />
  }
  if (rate >= 99 && item.status !== 'orange') {
    return <ChannelTag label={t('Excellent')} tone='healthy' />
  }
  if (rate < 90 || item.status === 'orange') {
    return <ChannelTag label={t('Warning')} tone='warning' />
  }
  return <ChannelTag label={t('Normal')} tone='healthy' />
}

export function FlowRole({ item, t }: StatusProps) {
  const roles: Record<string, string> = {
    primary: 'Main flow',
    secondary: 'Secondary flow',
    relay: 'Relay flow',
    standby: 'Standby',
    health: 'Health dispatch',
  }
  return (
    <ChannelTag
      label={
        roles[item.flow_role] ? t(roles[item.flow_role]) : item.flow_role || '—'
      }
      tone={dispatchTones[item.flow_role] ?? 'muted'}
    />
  )
}

export function StabilityPriority({ item, t }: StatusProps) {
  const mode = item.dispatch_mode
  if (
    isDispatchBlocked(mode) ||
    mode === 'cold_start' ||
    Number(item.config_priority) < 0 ||
    Number(item.effective_priority) < 0 ||
    item.channel_status !== 1 ||
    !(item.total_count > 0)
  ) {
    return <span className='text-muted-foreground'>—</span>
  }
  const score = Number(item.dispatch_score ?? item.effective_priority ?? 0)
  return (
    <span
      className={successRateColors(score).text}
      title={t('Health dispatch')}
    >
      {score.toFixed(1)}%
    </span>
  )
}

const labelMap: Record<string, string> = {
  normal: 'Normal dispatch',
  health: 'Health dispatch',
  cold_start: 'Cold start',
  rate_limit_429: '429 rate limit',
  primary: 'Main flow',
  secondary: 'Secondary flow',
  relay: 'Relay flow',
  matched_block: 'Matched block',
  balance_insufficient: 'Insufficient balance',
  manual_fuse: 'Manual fuse',
  slow_divert: 'Slow divert',
  slow_divert_l1: 'Slow divert I',
  slow_divert_l2: 'Slow divert II',
  slow_divert_l3: 'Slow divert III',
  slow_divert_l4: 'Slow divert IV',
  slow_block: 'Slow block',
  diverting: 'Diverting',
  relay_downgrade: 'Relay downgrade',
  heavy_divert: 'Heavy divert',
  secondary_takeover: 'Secondary takeover',
  relay_takeover: 'Relay takeover',
  disaster_coflow: 'Disaster co-flow',
  all_recover: 'Recovery',
  all_probe: 'Disaster probe',
  primary_probe: 'Main flow probe',
  secondary_probe: 'Secondary flow probe',
  relay_probe: 'Relay flow probe',
  primary_waiting: 'Primary waiting',
  secondary_waiting: 'Secondary waiting',
  relay_waiting: 'Relay waiting',
  standby: 'Standby',
  standby_blocked: 'Standby blocked',
  no_healthy_standby: 'No healthy standby',
  excluded: 'Excluded',
}

const redModes = new Set([
  'matched_block',
  'balance_insufficient',
  'manual_fuse',
  'slow_divert_l3',
  'slow_divert_l4',
  'slow_block',
  'relay_downgrade',
  'heavy_divert',
  'automatic_block',
  'manual_block',
  'empty_circuit',
])
const orangeModes = new Set([
  'disaster_coflow',
  'all_recover',
  'all_probe',
  'diverting',
  'slow_divert',
  'slow_divert_l1',
  'slow_divert_l2',
  'no_healthy_standby',
  'rate_limit_429',
  'empty_penalty',
  'empty_degraded',
  'half_open',
  'recovering',
])
const dispatchTones: Partial<Record<string, Tone>> = {
  primary: 'healthy',
  secondary: 'secondary',
  secondary_takeover: 'secondary',
  relay: 'info',
  relay_takeover: 'info',
  standby: 'info',
}

export function DispatchBadge({
  item,
  t,
}: {
  item: Pick<
    ChannelMonitorChannelStats,
    'dispatch_mode' | 'dispatch_mode_label' | 'paused_models'
  >
  t: StatusProps['t']
}) {
  const pauseTag = modelPauseTag(item, t)
  if (pauseTag) return pauseTag
  const mode = item.dispatch_mode
  const useServerLabel =
    [
      'automatic_block',
      'manual_block',
      'empty_circuit',
      'empty_penalty',
      'empty_degraded',
      'half_open',
      'recovering',
    ].includes(mode) && item.dispatch_mode_label
  const label = useServerLabel || (labelMap[mode] && t(labelMap[mode]))
  if (!label) {
    return <span className='text-muted-foreground'>—</span>
  }
  let tone = dispatchTones[mode] ?? 'muted'
  if (redModes.has(mode)) tone = 'danger'
  if (orangeModes.has(mode)) tone = 'warning'
  return (
    <ChannelTag label={label} detail={item.dispatch_mode_label} tone={tone} />
  )
}
