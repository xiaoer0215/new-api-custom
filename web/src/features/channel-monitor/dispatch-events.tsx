import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'

import {
  readDispatchStatus,
  type DispatchSettings,
  type DispatchStatus,
} from './dispatch-api'
import type { DispatchPage } from './section-registry'

function eventLabels(t: TFunction): Record<string, string> {
  return {
    system_cpu_overloaded: t('CPU overload'),
    system_memory_overloaded: t('Memory overload'),
    system_disk_overloaded: t('Disk overload'),
    user_concurrency: t('User concurrency limit'),
    user_rpm: t('User RPM limit'),
    no_available_channel: t('No available channels'),
    setup_failed: t('Channel setup failed'),
    concurrency: t('Concurrent requests'),
    rpm: t('RPM'),
    tpm: t('TPM'),
    cooldown: t('Cooling down'),
    queue_full: t('Queue full'),
    queue_timeout: t('Queue timeout'),
    canceled: t('Canceled'),
    current: t('Current'),
    stale: t('Stale data'),
    unsupported: t('Unsupported'),
    unavailable: t('Unavailable'),
    unknown: t('Unknown'),
    selected: t('Selected'),
    skipped: t('Skipped'),
    retry: t('Retry'),
    success: t('Success'),
    failure: t('Failed'),
    rejected: t('Blocked'),
    disabled: t('Disabled'),
    priority: t('Priority'),
    manual_fuse: t('Manual fuse'),
    price_guard: t('Upstream price protection'),
    capacity: t('Channel limits'),
    affinity: t('Session affinity'),
    weighted: t('Weighted selection'),
    pinned: t('Pinned channel'),
    queue: t('Queued'),
    skip: t('Skipped'),
    finish: t('Ended'),
    select: t('Selected'),
    switch: t('Switch channel'),
    reject: t('Blocked'),
    key: t('Key selection'),
    weighted_draw: t('Weighted selection'),
    disabled_or_circuit: t('Disabled or circuit open'),
    overflow: t('Overflow threshold reached'),
    flow_share: t('Flow role dispatch'),
    lower_priority: t('Lower priority'),
    neutral: t('No health change'),
    empty_circuit: t('Empty response circuit'),
    load_or_share: t('Load or traffic split'),
    session_key: t('Reuse the upstream key per session'),
    affinity_unavailable: t('Session channel unavailable'),
    already_tried: t('Already attempted'),
    priority_blocked: t('Priority blocked'),
    model_rate: t('Model rate limit'),
  }
}

function EventTable(props: {
  headers: string[]
  rows: { id: string; cells: ReactNode[] }[]
}) {
  const { t } = useTranslation()
  return (
    <Table className='text-xs tabular-nums'>
      <TableHeader>
        <TableRow>
          {props.headers.map((col) => (
            <TableHead key={col}>{col}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {props.rows.length ? (
          props.rows.map((row) => (
            <TableRow key={row.id}>
              {row.cells.map((c, k) => (
                <TableCell
                  className='max-w-80 break-words whitespace-normal'
                  key={props.headers[k]}
                >
                  {c}
                </TableCell>
              ))}
            </TableRow>
          ))
        ) : (
          <TableRow>
            <TableCell
              className='text-muted-foreground py-8 text-center'
              colSpan={props.headers.length}
            >
              {t('No data yet')}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

export function DispatchEvents(props: {
  page: DispatchPage
  settings: DispatchSettings
  userId: number
}) {
  const { t, i18n } = useTranslation()
  const [search, setSearch] = useState('')
  const [request, setRequest] = useState('')
  const query = useQuery({
    queryKey: ['dispatch-status', props.userId, request],
    queryFn: () => readDispatchStatus(request),
    gcTime: 0,
    retry: false,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  })
  const data = query.data
  const names = new Map(props.settings.channels.map((c) => [c.id, c.name]))
  const label = (id: number) => (id ? `#${id} ${names.get(id) ?? ''}` : '—')
  const fmt = (value: number) =>
    value
      ? new Date(value * 1000).toLocaleString(toIntlLocale(i18n.language))
      : '—'
  const labels = eventLabels(t)
  const translate = (code: string) =>
    Object.hasOwn(labels, code) ? labels[code] : code || '—'
  const reason = (code: string) =>
    code?.startsWith('pool_')
      ? `${t('Shared pool')} · ${translate(code.slice(5))}`
      : translate(code)
  const capacity = (v: DispatchStatus['capacity'][string]) =>
    v.cooldown_until ? '0' : v.effective_concurrency || t('Unlimited')
  const p = props.settings.policy
  const occurrences = new Map<string, number>()
  const enabled =
    p.enabled &&
    (
      {
        load: p.capacity_enabled || p.pool_enabled || p.recovery_enabled,
        rates: p.price_enabled,
        rejections: p.rejections_enabled,
        traces: p.trace_enabled,
      } as Partial<Record<DispatchPage, boolean>>
    )[props.page]
  return (
    <section className='min-w-0 space-y-3'>
      <div className='flex flex-wrap items-center gap-2'>
        {props.page === 'traces' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (request === search.trim()) void query.refetch()
              else setRequest(search.trim())
            }}
            className='flex min-w-0 flex-1 items-center gap-2'
          >
            <Input
              type='search'
              aria-label={t('Request ID')}
              className='border-foreground/50 h-9 max-w-80 min-w-24'
              placeholder={t('Request ID')}
              value={search}
              maxLength={128}
              onChange={(e) => {
                setSearch(e.target.value)
                if (!e.target.value) setRequest('')
              }}
            />
            <Button variant='outline' type='submit'>
              {t('Search')}
            </Button>
          </form>
        )}
        <span className='text-muted-foreground text-xs'>
          {t('Auto-refreshing every {{seconds}}s', { seconds: 15 })}
        </span>
        <Button
          type='button'
          size='icon-sm'
          variant='outline'
          onClick={() => void query.refetch()}
          aria-label={t('Refresh')}
          disabled={query.isFetching}
        >
          <RefreshCw className={query.isFetching ? 'animate-spin' : ''} />
        </Button>
      </div>
      {!enabled && (
        <p className='text-muted-foreground text-xs'>
          {t('Disabled')} · {t('Dispatch rules')}
        </p>
      )}
      {(props.page === 'traces' || props.page === 'rejections') && (
        <p className='text-muted-foreground text-xs'>
          {t('Records are local to this instance and reset on restart.')}
        </p>
      )}
      {query.isPending && <p role='status'>{t('Loading…')}</p>}
      {query.isError && (
        <div role='alert' className='text-destructive break-words'>
          {query.error.message || t('Loading failed')}
        </div>
      )}
      {data && props.page === 'load' && (
        <EventTable
          headers={[
            t('Channel'),
            t('In flight / capacity'),
            t('Queued'),
            t('RPM'),
            t('TPM'),
            t('Shared pool'),
            `${t('Concurrent requests')} / RPM / TPM`,
            t('Recovery'),
          ]}
          rows={Object.entries(data.capacity ?? {}).map(([id, x]) => {
            const pool = p.pool_enabled && p.channels[id]?.pool
            return {
              id,
              cells: [
                label(+id),
                `${x.in_flight} / ${capacity(x)}`,
                x.waiting,
                x.rpm,
                x.tpm,
                pool || '—',
                pool
                  ? [x.pool_in_flight, x.pool_rpm, x.pool_tpm].join(' / ')
                  : '—',
                fmt(x.cooldown_until),
              ],
            }
          })}
        />
      )}
      {data && props.page === 'rates' && (
        <EventTable
          headers={[
            t('Channel'),
            t('Upstream rate'),
            t('Threshold'),
            t('Status'),
            t('Action'),
            t('Time'),
          ]}
          rows={(data.rates ?? []).map((r) => {
            let action: ReactNode = '—'
            if (r.blocked) {
              action = (
                <span className='text-destructive font-medium'>
                  {t('Blocked')}
                </span>
              )
            } else if (r.alert) {
              action = (
                <span className='font-medium text-amber-700 dark:text-amber-300'>
                  {t('Alert only')}
                </span>
              )
            }
            return {
              id: String(r.channel_id),
              cells: [
                label(r.channel_id),
                r.rate ?? '—',
                r.threshold,
                translate(r.status),
                action,
                fmt(r.at),
              ],
            }
          })}
        />
      )}
      {data && props.page === 'rejections' && (
        <EventTable
          headers={[t('Reason'), t('Total requests'), t('Last occurrence')]}
          rows={(data.rejections ?? []).map((r) => ({
            id: r.reason,
            cells: [reason(r.reason), r.count, fmt(r.last_at)],
          }))}
        />
      )}
      {data && props.page === 'traces' && (
        <EventTable
          headers={[
            t('Time'),
            t('Request ID'),
            t('Group'),
            t('Model'),
            t('Channel'),
            t('Action'),
            t('Reason'),
          ]}
          rows={(data.traces ?? []).map((r) => {
            const event = [
              r.request_id,
              r.at,
              r.channel_id,
              r.action,
              r.reason,
            ].join('/')
            const sequence = (occurrences.get(event) ?? 0) + 1
            occurrences.set(event, sequence)
            return {
              id: `${event}/${sequence}`,
              cells: [
                fmt(r.at),
                <button
                  key={r.request_id}
                  type='button'
                  className='text-primary text-left break-all underline-offset-2 hover:underline'
                  onClick={() => {
                    setRequest(r.request_id)
                    setSearch(r.request_id)
                  }}
                >
                  {r.request_id}
                </button>,
                r.group || '—',
                r.model || '—',
                label(r.channel_id),
                translate(r.action),
                reason(r.reason),
              ],
            }
          })}
        />
      )}
    </section>
  )
}
