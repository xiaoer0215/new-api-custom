/*
Copyright (C) 2023-2026 QuantumNous
*/
import { Check, Copy, ReceiptText, Route } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { StatusBadge, type StatusBadgeProps } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import {
  formatLogQuota,
  formatTimestampToDate,
  formatUseTime,
} from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'

import type { UsageLog } from '../../data/schema'
import { logTokenName } from '../../lib/format'
import { getLogTypeConfig, isTimingLogType } from '../../lib/utils'
import type { LogOtherData } from '../../types'
import { StreamTpsCell } from '../timing-metrics-cell'

function Identifier(props: { label: string; value: string }) {
  const { t } = useTranslation()
  const { copiedText, copyToClipboard } = useCopyToClipboard({ notify: false })
  return (
    <div className='bg-muted/80 flex min-w-0 items-center gap-2 rounded-md px-3 py-1.5 text-xs sm:gap-4'>
      <span className='text-muted-foreground shrink-0'>{props.label}</span>
      <code className='min-w-0 flex-1 font-semibold break-all'>
        {props.value}
      </code>
      <Button
        size='icon-sm'
        variant='ghost'
        className='text-muted-foreground size-7 shrink-0'
        title={t('Copy to clipboard')}
        aria-label={`${t('Copy to clipboard')} · ${props.label}`}
        onClick={() => copyToClipboard(props.value)}
      >
        {copiedText === props.value ? (
          <Check className='text-success' />
        ) : (
          <Copy />
        )}
      </Button>
    </div>
  )
}

function Metric(props: { label: string; children: ReactNode }) {
  return (
    <div className='flex min-w-0 items-baseline justify-between gap-3 leading-5'>
      <dt className='text-muted-foreground shrink-0'>{props.label}</dt>
      <dd className='min-w-0 text-end font-medium [overflow-wrap:anywhere] tabular-nums'>
        {props.children}
      </dd>
    </div>
  )
}

export function LogOverview(props: {
  log: UsageLog
  other: LogOtherData | null
  isAdmin: boolean
  sensitiveVisible: boolean
}) {
  const { t } = useTranslation()
  const { log, other, isAdmin, sensitiveVisible } = props
  const { copiedText, copyToClipboard } = useCopyToClipboard({ notify: false })
  const config = getLogTypeConfig(log.type)
  const timing = isTimingLogType(log.type)
  const provider = log.model_name ? resolveModelProvider(log.model_name) : null
  const conversions = Array.isArray(other?.request_conversion)
    ? other.request_conversion.filter(Boolean)
    : []
  const conversion =
    conversions.length > 1 ? conversions.join(' → ') : t('Native format')
  const channelIds = other?.admin_info?.use_channel
  const showIp = timing || (isAdmin && log.type === 1 && !!log.ip)
  const group = log.group || other?.group
  const showCost = timing

  return (
    <section className='min-w-0 space-y-3.5 px-4 py-4 sm:px-6'>
      <div className='flex min-w-0 flex-wrap items-center justify-between gap-3'>
        <div className='flex min-w-0 flex-1 basis-56 items-center gap-3'>
          <span
            className='bg-muted/65 text-primary flex size-10 shrink-0 items-center justify-center rounded-md border'
            aria-hidden
          >
            {provider?.icon ? (
              getLobeIcon(provider.icon, 24)
            ) : (
              <ReceiptText className='size-5' />
            )}
          </span>
          <div className='grid min-w-0 gap-0.5'>
            <div className='flex min-w-0 flex-wrap items-center gap-2'>
              <strong className='min-w-0 text-base leading-6 font-semibold [overflow-wrap:anywhere]'>
                {log.model_name || t(config.label)}
              </strong>
              {log.model_name && (
                <span className='inline-flex items-center'>
                  <StatusBadge
                    label={t(config.label)}
                    variant={config.color as StatusBadgeProps['variant']}
                    size='sm'
                    copyable={false}
                  />
                </span>
              )}
            </div>
            <div className='text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs tabular-nums'>
              <time>{formatTimestampToDate(log.created_at)}</time>
              {isAdmin && log.username && (
                <span className='max-w-full truncate'>
                  · {sensitiveVisible ? log.username : '••••'}
                </span>
              )}
              {timing && (
                <>
                  <span aria-hidden>·</span>
                  <StreamTpsCell
                    compact
                    isStream={log.is_stream}
                    isTask={other?.is_task}
                    isSyncTask={other?.task_sync}
                    tokensPerSecond={
                      log.use_time > 0 && log.completion_tokens > 0
                        ? log.completion_tokens / log.use_time
                        : null
                    }
                  />
                </>
              )}
            </div>
          </div>
        </div>
        {showCost && (
          <div className='flex min-w-0 flex-wrap items-baseline gap-x-2 text-end max-sm:w-full max-sm:justify-between'>
            <span className='text-muted-foreground text-[13px]'>
              {t('Total Cost')}
            </span>
            <strong className='text-primary text-[22px] leading-7 font-semibold [overflow-wrap:anywhere] tabular-nums'>
              {formatLogQuota(log.quota)}
            </strong>
          </div>
        )}
      </div>
      {(log.request_id || log.upstream_request_id) && (
        <div className='grid min-w-0 gap-1.5'>
          {log.request_id && (
            <Identifier label={t('Request ID')} value={log.request_id} />
          )}
          {log.upstream_request_id && (
            <Identifier
              label={t('Upstream Request ID')}
              value={log.upstream_request_id}
            />
          )}
        </div>
      )}
      <dl className='grid min-w-0 gap-x-10 gap-y-2.5 text-[13px] empty:hidden sm:grid-cols-2'>
        {isAdmin && log.channel > 0 && (
          <Metric label={t('Channel')}>
            {log.channel}
            {log.channel_name &&
              ` (${sensitiveVisible ? log.channel_name : '••••'})`}
          </Metric>
        )}
        {isAdmin && Array.isArray(channelIds) && channelIds.length > 0 && (
          <Metric label={t('Retry Chain')}>{channelIds.join(' → ')}</Metric>
        )}
        {log.token_name && (
          <Metric label={t('Token')}>
            {sensitiveVisible ? logTokenName(log, t) : '••••'}
          </Metric>
        )}
        {group && (
          <Metric label={t('Group')}>
            {sensitiveVisible ? group : '••••'}
          </Metric>
        )}
        {showIp && (
          <Metric label={t('IP Address')}>
            {sensitiveVisible ? log.ip || t('Not recorded') : '••••'}
          </Metric>
        )}
        {timing && log.use_time > 0 && (
          <Metric label={t('Response Time')}>
            {formatUseTime(log.use_time)}
            {log.is_stream && other?.frt != null && other.frt > 0 && (
              <span className='text-muted-foreground'>
                {' '}
                (FRT: {formatUseTime(other.frt / 1000)})
              </span>
            )}
          </Metric>
        )}
        {isAdmin &&
          log.type !== 6 &&
          (other?.request_path || conversions.length > 0) && (
            <Metric
              label={other?.request_path ? t('Path') : t('Request Conversion')}
            >
              {other?.request_path && (
                <code className='font-mono font-semibold'>
                  {other.request_path}
                </code>
              )}
              <button
                type='button'
                title={t('Copy to clipboard')}
                aria-label={`${t('Request Conversion')} · ${conversion}`}
                onClick={() => copyToClipboard(conversion)}
                className='bg-primary/8 text-primary ms-2 inline-flex max-w-full cursor-pointer items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs [overflow-wrap:anywhere] hover:underline'
              >
                {copiedText === conversion ? (
                  <Check className='size-3' />
                ) : (
                  <Route className='size-3' />
                )}
                {conversion}
              </button>
            </Metric>
          )}
        {other?.reasoning_effort && (
          <Metric label={t('Reasoning Effort')}>
            {other.reasoning_effort}
          </Metric>
        )}
      </dl>
    </section>
  )
}
