import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'

import type { ChannelSample, Entry } from './api'
import { useMarginFormat } from './format'
import { IntervalReason } from './unallocated-costs'

function useSampleTime() {
  const { locale } = useMarginFormat()
  const stamp = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'short',
    timeStyle: 'medium',
  })
  return (time: number) => stamp.format(time * 1000)
}

function SampleStatus({ row }: { row: ChannelSample }) {
  const { t } = useTranslation()
  const stamp = useSampleTime()
  const status = new Map([
    ['sampled', t('Usage query succeeded')],
    ['failed', t('Request failed')],
    ['disabled', t('Sampling paused')],
    ['unsupported', t('No cumulative usage API')],
    ['mismatch', t('Usage count mismatch')],
  ])
  const errors = new Map([
    [403, t('Usage query denied')],
    [404, t('Usage endpoint not found')],
    [429, t('Rate limited')],
  ])
  const message = status.get(row.status) ?? t('No cost sample')
  return (
    <div className='flex min-w-0 flex-wrap gap-x-3 gap-y-1'>
      <span
        className={
          row.status === 'failed' || row.status === 'mismatch'
            ? 'text-[var(--gold)]'
            : undefined
        }
      >
        {row.http_code
          ? `HTTP ${row.http_code} · ${errors.get(row.http_code) ?? message}`
          : message}
        {row.stale && ` · ${t('Stale')}`}
      </span>
      {row.checked_at && <span>{stamp(row.checked_at)}</span>}
      {row.retry_at && (
        <span>
          {t('Earliest retry')} {stamp(row.retry_at)}
        </span>
      )}
    </div>
  )
}

export function ChannelDiagnostics({ samples }: { samples: ChannelSample[] }) {
  const { t } = useTranslation()
  const stamp = useSampleTime()
  if (!samples.length) return null
  const label = t('Channel sampling status')
  const needsReview = (row: ChannelSample) =>
    row.status === 'failed' || row.status === 'mismatch' || row.stale
  const rows = [...samples].sort(
    (a, b) => Number(!!needsReview(b)) - Number(!!needsReview(a))
  )
  return (
    <Collapsible className='border-b px-4 py-1 text-xs sm:px-5'>
      <CollapsibleTrigger className='group flex min-h-9 w-full cursor-pointer items-center gap-2 text-left'>
        <span className='font-medium'>{label}</span>
        <span className='text-muted-foreground'>{samples.length}</span>
        <ChevronDown
          size={16}
          aria-hidden
          className='ml-auto group-aria-expanded:rotate-180'
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul
          aria-label={label}
          tabIndex={0}
          className='max-h-72 divide-y overflow-y-auto overscroll-contain'
        >
          {rows.map((row) => (
            <li
              key={row.channel_id}
              className='grid min-w-0 gap-1 py-2 leading-5 [overflow-wrap:anywhere] sm:grid-cols-[1fr_2fr_1fr] sm:gap-4'
            >
              <span className='font-medium'>
                #{row.channel_id} {row.channel_name}
                {row.protocol && (
                  <span className='text-muted-foreground ml-2'>
                    {row.protocol}
                  </span>
                )}
              </span>
              <SampleStatus row={row} />
              <span className='text-muted-foreground sm:text-right'>
                {t('Upstream rate')} {row.rate_status === 'stale' && t('Stale')}
                {row.rate_status !== 'stale' &&
                  (row.rate == null ? t('Unknown') : `${row.rate}×`)}
                {row.rate_sampled_at && (
                  <span className='block'>{stamp(row.rate_sampled_at)}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

export function CallEvidence({
  active,
  sample,
}: {
  active: Entry
  sample?: ChannelSample
}) {
  const { t } = useTranslation()
  const { money, locale } = useMarginFormat()
  const stamp = useSampleTime()
  const outcomes = new Map([
    ['empty_response', t('Empty upstream response')],
    ['client_gone', t('Client disconnected')],
    ['tool_charge', t('Tool charges')],
    ['refund', t('Refund')],
    ['error', t('Request failed')],
  ])
  return (
    <div className='text-muted-foreground mt-2 space-y-1 text-xs leading-5 [overflow-wrap:anywhere]'>
      {active.cost_reason && (
        <p className='text-[var(--gold)]'>
          <IntervalReason reason={active.cost_reason} />
        </p>
      )}
      {active.cost_sampled_at && (
        <p>
          {t('Cost sample time')} {stamp(active.cost_sampled_at)}
        </p>
      )}
      {active.request_id && (
        <p>
          {t('Request ID')} {active.request_id}
        </p>
      )}
      <div className='flex flex-wrap gap-x-3'>
        {active.prompt_tokens != null && (
          <span>
            {t('Input tokens')} {active.prompt_tokens.toLocaleString(locale)}
          </span>
        )}
        {active.completion_tokens != null && (
          <span>
            {t('Output tokens')}{' '}
            {active.completion_tokens.toLocaleString(locale)}
          </span>
        )}
        {active.response_status && (
          <span className='text-foreground'>
            {outcomes.get(active.response_status)}
          </span>
        )}
      </div>
      {!!active.attempt_channels?.length && (
        <p>
          {t('Channel attempts')}{' '}
          {active.attempt_channels.map((id) => `#${id}`).join(' → ')}
        </p>
      )}
      {active.request_events?.map((event) => (
        <p key={event.id}>
          #{event.id} · {stamp(event.at)} · {t('Channel')} #{event.channel_id} ·{' '}
          {outcomes.get(event.kind) ?? t('Unknown')}{' '}
          {event.kind === 'refund'
            ? money(event.refund ?? null)
            : `· ${t('Upstream cost')} ${money(event.cost ?? null)}`}
        </p>
      ))}
      {sample && active.cost === null && !active.cost_batch && (
        <div className='border-t pt-1.5'>
          <p className='text-foreground'>{t('Latest channel check')}</p>
          <SampleStatus row={sample} />
        </div>
      )}
    </div>
  )
}
