import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TableCell, TableRow } from '@/components/ui/table'

import { ChannelGroups } from './channel-groups'
import { sameChannelLimit, type DispatchPolicy } from './dispatch-api'
import {
  channelBlockLabel,
  channelStateLabels,
  type ChannelRow,
} from './dispatch-channel-rows'
import { formatUpstreamRatio } from './format-upstream-ratio'

const tones = {
  enabled: 'success',
  manual: 'secondary',
  auto: 'destructive',
  blocked: 'warning',
  unknown: 'outline',
} as const

export function ChannelLimitRow(props: {
  policy: DispatchPolicy
  saved: DispatchPolicy
  onChange: (next: DispatchPolicy) => void
  disabled: boolean
  row: ChannelRow
  onEdit: (trigger: HTMLButtonElement) => void
}) {
  const { t } = useTranslation()
  const { channel, state, reason, missing } = props.row
  const id = String(channel.id)
  const limit = props.policy.channels[id]
  const original = props.saved.channels[id]
  const changed = !sameChannelLimit(limit, original)
  const detail = channelBlockLabel(reason, t)
  const partialScope =
    (reason === 'price_guard' || reason === 'cooldown') &&
    props.saved.groups.length > 0 &&
    props.row.groups.some((g) => !props.saved.groups.includes(g))
  const affectedGroups = partialScope
    ? props.row.groups.filter((g) => props.saved.groups.includes(g))
    : []
  const bound = (value?: number) => {
    if (value === undefined || value === 0) return '—'
    return Number.isFinite(value) ? String(value) : t('Invalid input')
  }
  let maximumRateLabel = '—'
  if (limit?.price_basis === 'margin') {
    maximumRateLabel = `${t('Margin after commission')} < ${limit.min_margin ?? 0}%`
  } else if (limit?.price_basis === 'sale') {
    maximumRateLabel = t('Cost exceeds sale price')
  } else if (limit?.max_rate) {
    maximumRateLabel = `${bound(limit.max_rate)}×`
  }
  const duplicateCurrentRate =
    !limit?.price_basis &&
    limit?.max_rate != null &&
    limit.max_rate > 0 &&
    channel.upstream_ratio != null &&
    Math.abs(limit.max_rate - channel.upstream_ratio) < 1e-9
  return (
    <TableRow className='@max-2xl/limits:grid @max-2xl/limits:h-auto! @max-2xl/limits:grid-cols-[minmax(0,1fr)_auto] @max-2xl/limits:items-start @max-2xl/limits:gap-x-2 @max-2xl/limits:gap-y-2 @max-2xl/limits:p-3 @max-2xl/limits:[&>td]:p-0'>
      <TableCell className='ps-3 [overflow-wrap:anywhere] whitespace-normal'>
        <span className='block font-medium'>
          {channel.name || t('Unknown')}
        </span>
        <span className='text-muted-foreground text-xs'>#{id}</span>
        {changed && (
          <span className='text-primary ms-2 text-xs'>{t('Modified')}</span>
        )}
      </TableCell>
      <TableCell className='whitespace-normal @max-2xl/limits:col-span-2 @max-2xl/limits:row-start-2'>
        {channel.group ? (
          <ChannelGroups group={channel.group} />
        ) : (
          <span className='text-muted-foreground text-xs'>{t('No group')}</span>
        )}
      </TableCell>
      <TableCell className='whitespace-normal @max-2xl/limits:col-start-2 @max-2xl/limits:row-start-1 @max-2xl/limits:max-w-28 @max-2xl/limits:text-end'>
        <Badge
          variant={tones[state]}
          className='h-auto max-w-full rounded-sm px-1.5 [overflow-wrap:anywhere] whitespace-normal'
        >
          {channelStateLabels(t)[state]}
        </Badge>
        {detail && (
          <span className='text-muted-foreground mt-1 block text-xs [overflow-wrap:anywhere]'>
            {detail}
            {affectedGroups.length > 0 && (
              <span className='block'>{affectedGroups.join(', ')}</span>
            )}
          </span>
        )}
      </TableCell>
      <TableCell className='[overflow-wrap:anywhere] whitespace-normal @max-2xl/limits:col-span-2'>
        <span className='text-muted-foreground me-2 text-xs @2xl/limits:hidden'>
          {t('Concurrent requests')}
        </span>
        <span>
          {limit?.concurrency === 0 || !limit
            ? t('No limits')
            : bound(limit.concurrency)}
        </span>
        <span className='text-muted-foreground text-xs @max-2xl/limits:ms-3 @2xl/limits:block'>
          <span className='me-2 @2xl/limits:hidden'>RPM / TPM</span>
          {bound(limit?.rpm)} / {bound(limit?.tpm)}
        </span>
      </TableCell>
      <TableCell className='[overflow-wrap:anywhere] whitespace-normal'>
        <span className='text-muted-foreground me-2 text-xs @2xl/limits:hidden'>
          {t('Shared pool')}
        </span>
        {limit?.pool ? (
          <span
            title={limit.pool}
            className='inline-block max-w-full truncate align-bottom'
          >
            {props.policy.auto_pools[limit.pool]
              ? `${t('Automatically grouped')} · ${limit.pool.slice(-8)}`
              : limit.pool}
          </span>
        ) : (
          '—'
        )}
        <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs'>
          <span
            className='text-muted-foreground whitespace-nowrap'
            title={channel.pricing_model || undefined}
          >
            {t('Upstream rate')} {formatUpstreamRatio(channel.upstream_ratio)}
          </span>
          {!duplicateCurrentRate && (
            <span
              className='text-muted-foreground whitespace-nowrap'
              title={t('Maximum upstream multiplier')}
            >
              <span className='me-1 @2xl/limits:hidden'>
                {t('Maximum upstream multiplier')}
              </span>
              {maximumRateLabel}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className='pe-3 text-end whitespace-normal'>
        {missing ? (
          <Button
            size='sm'
            variant='outline'
            disabled={props.disabled}
            onClick={() => {
              const channels = { ...props.policy.channels }
              delete channels[id]
              props.onChange({ ...props.policy, channels })
            }}
          >
            {t('Remove')}
          </Button>
        ) : (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-primary h-8 max-w-full rounded-md px-2 text-xs whitespace-normal @max-2xl/limits:h-9'
            aria-haspopup='dialog'
            disabled={props.disabled}
            onClick={(event) => props.onEdit(event.currentTarget)}
          >
            {t('Edit')}
          </Button>
        )}
      </TableCell>
    </TableRow>
  )
}
