import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  readDispatchHistory,
  readDispatchStatus,
  type DispatchSettings,
  type DispatchStatus,
} from './dispatch-api'
import { channelRows } from './dispatch-channel-rows'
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
    session_key_changed: t('Session key changed'),
    session_key_unavailable: t('Session key unavailable'),
    affinity_updated: t('Session binding updated'),
    recent_failure: t('Recent failure'),
    automation_block: t('Block traffic'),
    automation_pause: t('Pause new sessions'),
    strict_session_binding_unavailable: t('Strict session channel unavailable'),
    stateful_session_binding_unavailable: t(
      'Original session channel required'
    ),
    affinity_unavailable: t('Session channel unavailable'),
    already_tried: t('Already attempted'),
    priority_blocked: t('Priority blocked'),
    model_rate: t('Model rate limit'),
    invalid_token: t('Invalid token'),
    ip_restricted: t('IP restricted'),
    access_denied: t('Access denied'),
    api_paused: t('API calls paused'),
    insufficient_balance: t('Insufficient balance'),
    token_quota: t('Token quota'),
    shared_state_unavailable: t('Shared state unavailable'),
    candidate: t('Candidate'),
    scored: t('Dispatch score'),
    single_candidate: t('Single candidate'),
    channel_key: t('Key selection'),
    settle: t('Settlement'),
    group_strategy_cost: t('Cost-first'),
    group_strategy_stability: t('Stability-first'),
    group_strategy_value: t('Value for money'),
    auth: t('Authentication'),
    access: t('Access control'),
    performance: t('Performance'),
    rate_limit: t('Rate limited'),
    billing: t('Billing'),
    dispatch: t('Dispatch management'),
    other: t('Other'),
  }
}

function RejectionTrend(props: {
  points: { at: number; count: number }[]
  days: number
  updatedAt: number
}) {
  const { t, i18n } = useTranslation()
  const step = props.days === 1 ? 3600 : 86400
  const end = Math.floor(props.updatedAt / 1000 / step) * step
  const count = (props.days * 86400) / step
  const totals = new Map(props.points.map((point) => [point.at, point.count]))
  const max = Math.max(1, ...totals.values())
  const date = new Intl.DateTimeFormat(toIntlLocale(i18n.language), {
    timeZone: 'UTC',
    ...(props.days === 1
      ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
      : { month: '2-digit', day: '2-digit' }),
  })
  return (
    <figure className='min-w-0 rounded-md border p-3'>
      <figcaption className='mb-2 text-xs font-medium'>
        {t('Rejection trend')} · UTC
      </figcaption>
      <ol className='flex gap-1 overflow-x-auto pb-1 text-center text-[11px] tabular-nums'>
        {Array.from({ length: count + 1 }, (_, index) => {
          const at = end - (count - index) * step
          const amount = totals.get(at) ?? 0
          return (
            <li key={at} className='min-w-10 flex-1'>
              <span>{amount}</span>
              <div
                aria-hidden
                className='my-1 flex h-10 items-end justify-center'
              >
                <span
                  className='bg-primary/75 w-2/3 max-w-10 rounded-t-sm'
                  style={{
                    height: amount ? `max(2px, ${(amount / max) * 100}%)` : 0,
                  }}
                />
              </div>
              <time
                className='text-muted-foreground'
                dateTime={new Date(at * 1000).toISOString()}
              >
                {date.format(at * 1000)}
              </time>
            </li>
          )
        })}
      </ol>
    </figure>
  )
}

function EventTable(props: {
  channelView?: boolean
  headers: string[]
  rows: { id: string; cells: ReactNode[] }[]
}) {
  const { t } = useTranslation()
  return (
    <Table
      className={cn(
        'text-xs tabular-nums',
        props.channelView &&
          '@max-3xl/events:block @max-3xl/events:[&_tbody]:block'
      )}
    >
      <TableHeader
        className={props.channelView ? '@max-3xl/events:sr-only' : undefined}
      >
        <TableRow>
          {props.headers.map((col) => (
            <TableHead key={col}>{col}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {props.rows.length ? (
          props.rows.map((row) => (
            <TableRow
              key={row.id}
              className={
                props.channelView
                  ? '@max-3xl/events:grid @max-3xl/events:h-auto! @max-3xl/events:grid-cols-2 @max-3xl/events:gap-3 @max-3xl/events:py-3'
                  : undefined
              }
            >
              {row.cells.map((c, k) => (
                <TableCell
                  className={cn(
                    'max-w-80 [overflow-wrap:anywhere] whitespace-normal',
                    props.channelView &&
                      '@max-3xl/events:min-w-0 @max-3xl/events:max-w-none @max-3xl/events:px-2 @max-3xl/events:py-0',
                    props.channelView &&
                      k === 0 &&
                      '@max-3xl/events:col-span-full @max-3xl/events:text-sm @max-3xl/events:font-medium'
                  )}
                  key={props.headers[k]}
                >
                  {props.channelView && k > 0 && (
                    <span
                      aria-hidden
                      className='text-muted-foreground mb-0.5 hidden text-[11px] @max-3xl/events:block'
                    >
                      {props.headers[k]}
                    </span>
                  )}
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
  group: string
  onGroupChange: (group: string) => void
  userId: number
}) {
  const { t, i18n } = useTranslation()
  const [search, setSearch] = useState('')
  const [request, setRequest] = useState('')
  const [days, setDays] = useState(1)
  const [rejectionReason, setRejectionReason] = useState('')
  const rejections = props.page === 'rejections'
  const needsHistory = props.page === 'traces' || props.page === 'rejections'
  const query = useQuery({
    queryKey: ['dispatch-status', props.userId, request],
    queryFn: () => readDispatchStatus(request),
    enabled: !needsHistory,
    gcTime: 0,
    retry: false,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  })
  const historyQuery = useQuery({
    queryKey: [
      'dispatch-history',
      props.userId,
      props.page,
      props.group,
      request,
      days,
      rejectionReason,
    ],
    queryFn: () =>
      readDispatchHistory(request, {
        group: props.group,
        ...(rejections && { action: 'reject', days, reason: rejectionReason }),
      }),
    enabled: needsHistory,
    gcTime: 0,
    retry: false,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  })
  const activeQuery = needsHistory ? historyQuery : query
  const data = query.data
  const history = historyQuery.data
  const groupFilter = props.page === 'load' || props.page === 'rates'
  const groups = new Set<string>(needsHistory ? props.settings.groups : [])
  const matches = new Set<number>()
  const names = new Map<number, string>()
  const enabledChannels = new Set<number>()
  const channels = props.settings.channels
  for (const channel of channels) names.set(channel.id, channel.name)
  const rows = groupFilter
    ? channelRows(channels, props.settings.policy, data, undefined, props.group)
    : []
  for (const { channel, groups: membership, state } of rows) {
    if (state === 'enabled') enabledChannels.add(channel.id)
    for (const group of membership) groups.add(group)
    if (membership.includes(props.group)) matches.add(channel.id)
  }
  if (props.group) groups.add(props.group)
  const visible = (id: number) => !props.group || matches.has(id)
  const rank = (id: number) => (enabledChannels.has(id) ? 0 : 1)
  const load = Object.entries(data?.capacity ?? {})
    .filter(([id]) => visible(Number(id)))
    .sort(([a], [b]) => rank(+a) - rank(+b))
  const rates = (data?.rates ?? [])
    .filter((row) => visible(row.channel_id))
    .sort((a, b) => rank(a.channel_id) - rank(b.channel_id))

  const label = (id: number) => (id ? `#${id} ${names.get(id) ?? ''}` : '—')
  const fmt = (value: number) =>
    value
      ? new Date(value * 1000).toLocaleString(toIntlLocale(i18n.language))
      : '—'
  const labels = eventLabels(t)
  const reasons = new Set(history?.rejections?.map((row) => row.reason))
  if (rejectionReason) reasons.add(rejectionReason)
  const translate = (code: string) =>
    Object.hasOwn(labels, code) ? labels[code] : code || '—'
  const reason = (code: string) =>
    code?.startsWith('pool_')
      ? `${t('Shared pool')} · ${translate(code.slice(5))}`
      : translate(code)
  const capacity = (v: DispatchStatus['capacity'][string]) => {
    if (!v.state_available) return t('Unavailable')
    if (v.cooldown_until) return '0'
    return v.effective_concurrency || t('Unlimited')
  }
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
    <section className='@container/events min-w-0 space-y-3'>
      <div className='flex flex-wrap items-center gap-2'>
        {(groupFilter || needsHistory) && (
          <NativeSelect
            aria-label={t('Filter by group')}
            className='[&>select]:border-foreground/55 w-full min-w-0 sm:w-56 [&>select]:h-9 [&>select]:rounded-md [&>select]:text-xs'
            value={props.group}
            onChange={(event) => props.onGroupChange(event.target.value)}
          >
            <NativeSelectOption value=''>{t('All groups')}</NativeSelectOption>
            {[...groups]
              .sort((a, b) => a.localeCompare(b))
              .map((name) => (
                <NativeSelectOption value={name} key={name}>
                  {name}
                </NativeSelectOption>
              ))}
          </NativeSelect>
        )}
        {rejections && (
          <>
            <NativeSelect
              aria-label={t('Time range')}
              className='[&>select]:border-foreground/55 min-w-0 flex-1 sm:max-w-44 [&>select]:h-9 [&>select]:text-xs'
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
            >
              <NativeSelectOption value='1'>
                {t('Last 24 hours')}
              </NativeSelectOption>
              <NativeSelectOption value='7'>
                {t('Last 7 days')}
              </NativeSelectOption>
              <NativeSelectOption value='30'>
                {t('Last 30 days')}
              </NativeSelectOption>
            </NativeSelect>
            <NativeSelect
              aria-label={t('Rejection reason')}
              className='[&>select]:border-foreground/55 min-w-0 flex-1 sm:max-w-56 [&>select]:h-9 [&>select]:text-xs'
              value={rejectionReason}
              onChange={(event) => setRejectionReason(event.target.value)}
            >
              <NativeSelectOption value=''>
                {t('All reasons')}
              </NativeSelectOption>
              {[...reasons].map((code) => (
                <NativeSelectOption value={code} key={code}>
                  {reason(code)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </>
        )}
        {needsHistory && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (request === search.trim()) void activeQuery.refetch()
              else setRequest(search.trim())
            }}
            className='flex min-w-0 flex-1 basis-52 items-center gap-2'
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
          onClick={() => void activeQuery.refetch()}
          aria-label={t('Refresh')}
          disabled={activeQuery.isFetching}
        >
          <RefreshCw className={activeQuery.isFetching ? 'animate-spin' : ''} />
        </Button>
      </div>
      {!enabled && (
        <p className='text-muted-foreground text-xs'>
          {t('Disabled')} · {t('Dispatch rules')}
        </p>
      )}
      {needsHistory && (
        <p className='text-muted-foreground text-xs'>
          {t('Dispatch history is stored for 30 days.')}
        </p>
      )}
      {data &&
        props.page === 'load' &&
        load.some(([, row]) => !row.state_available) && (
          <div
            role='alert'
            className='text-destructive rounded-md border p-3 text-sm'
          >
            {t(
              'Shared dispatch state is unavailable. New requests are blocked until Redis is restored.'
            )}
          </div>
        )}
      {(needsHistory ? historyQuery.isPending : query.isPending) && (
        <p role='status'>{t('Loading…')}</p>
      )}
      {(needsHistory ? historyQuery.isError : query.isError) && (
        <div role='alert' className='text-destructive break-words'>
          {(needsHistory ? historyQuery.error : query.error)?.message ||
            t('Loading failed')}
        </div>
      )}
      {data && props.page === 'load' && (
        <EventTable
          channelView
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
          rows={load.map(([id, x]) => {
            const pool = p.pool_enabled && p.channels[id]?.pool
            const unavailable = t('Unavailable')
            let poolUsage = '—'
            if (!x.state_available) poolUsage = unavailable
            else if (pool) {
              poolUsage = [x.pool_in_flight, x.pool_rpm, x.pool_tpm].join(' / ')
            }
            return {
              id,
              cells: [
                label(+id),
                x.state_available
                  ? `${x.in_flight} / ${capacity(x)}`
                  : unavailable,
                x.state_available ? x.waiting : unavailable,
                x.state_available ? x.rpm : unavailable,
                x.state_available ? x.tpm : unavailable,
                pool ? (
                  <span
                    key='pool'
                    title={pool}
                    className='block max-w-40 truncate @max-3xl/events:max-w-full'
                  >
                    {p.auto_pools[pool]
                      ? `${t('Automatically grouped')} · ${pool.slice(-8)}`
                      : pool}
                  </span>
                ) : (
                  '—'
                ),
                poolUsage,
                x.state_available ? fmt(x.cooldown_until) : unavailable,
              ],
            }
          })}
        />
      )}
      {data && props.page === 'rates' && (
        <EventTable
          channelView
          headers={[
            t('Channel'),
            t('Price protection basis'),
            t('Threshold'),
            t('Status'),
            t('Action'),
            t('Time'),
          ]}
          rows={rates.map((r) => {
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
                r.basis ? (
                  <span className='flex flex-col gap-1'>
                    {r.basis === 'sale'
                      ? t('Cost exceeds sale price')
                      : t('Margin after commission')}
                    <small>
                      {r.margin == null
                        ? '—'
                        : `${r.margin.toFixed(2)}% · ${r.calls ?? 0} ${t('Requests')}`}
                    </small>
                  </span>
                ) : (
                  (r.rate ?? '—')
                ),
                r.basis ? `< ${r.threshold}%` : r.threshold,
                translate(r.status),
                action,
                fmt(r.at),
              ],
            }
          })}
        />
      )}
      {history && rejections && (
        <>
          {history.trend?.length ? (
            <RejectionTrend
              points={history.trend}
              days={days}
              updatedAt={historyQuery.dataUpdatedAt}
            />
          ) : null}
          <EventTable
            headers={[t('Reason'), t('Total requests'), t('Last occurrence')]}
            rows={(history.rejections ?? [])
              .filter((r) => !rejectionReason || r.reason === rejectionReason)
              .map((r) => ({
                id: r.reason,
                cells: [reason(r.reason), r.count, fmt(r.last_at)],
              }))}
          />
        </>
      )}
      {history && needsHistory && (
        <EventTable
          channelView
          headers={[
            t('Time'),
            t('Node'),
            t('Request ID'),
            t('Group'),
            t('Model'),
            t('Channel'),
            t('Action'),
            t('Reason'),
            t('Details'),
            t('Status'),
          ]}
          rows={(history.traces ?? []).map((r) => {
            const event = [
              r.request_id,
              r.at,
              r.channel_id,
              r.action,
              r.reason,
            ].join('/')
            const sequence = (occurrences.get(event) ?? 0) + 1
            occurrences.set(event, sequence)
            const details = [
              r.http_status && `HTTP ${r.http_status}`,
              r.stage && translate(r.stage),
              r.priority != null && `${t('Priority')} ${r.priority}`,
              r.score != null &&
                `${t('Dispatch score')} ${Number(r.score.toPrecision(4))}`,
              r.weight != null &&
                `${t('Weight')} ${Number(r.weight.toPrecision(4))}`,
              r.queue_ms != null && `${r.queue_ms} ms`,
              r.key_slot && `${t('Key slot')} #${r.key_slot}`,
              r.quota != null && formatQuota(r.quota),
              r.cache_hit != null &&
                (r.cache_hit ? t('Cache hit') : t('Cache miss')),
            ].filter(Boolean)
            const inputs = [
              r.success_ratio != null &&
                `${t('Success rate')} ${Number((r.success_ratio * 100).toFixed(2))}%`,
              r.latency_ms && `${t('Latency')} ${r.latency_ms} ms`,
              r.upstream_ratio != null &&
                `${t('Upstream rate')} ${r.upstream_ratio}×`,
              r.pressure != null &&
                `${t('Capacity usage')} ${Number((r.pressure * 100).toFixed(2))}%`,
              r.completion_ratio != null &&
                `${t('Completion rate')} ${Number((r.completion_ratio * 100).toFixed(2))}%`,
              r.cache_hit_ratio != null &&
                `${t('Cache hit rate')} ${Number((r.cache_hit_ratio * 100).toFixed(2))}%`,
              r.waiting != null && `${t('Queued')} ${r.waiting}`,
              r.balance != null && `${t('Balance')} ${r.balance}`,
              r.unit_cost != null &&
                `${t('Upstream cost')} $${Number((r.unit_cost * 1_000_000).toPrecision(6))}/1M tokens`,
            ].filter(Boolean)
            return {
              id: `${event}/${sequence}`,
              cells: [
                fmt(r.at),
                r.node_name || '—',
                r.request_id ? (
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
                  </button>
                ) : (
                  '—'
                ),
                r.group || '—',
                r.model || '—',
                label(r.channel_id),
                translate(r.action),
                reason(r.reason),
                inputs.length ? (
                  <details key='inputs'>
                    <summary className='cursor-pointer underline-offset-2 hover:underline'>
                      {details.join(' · ') || t('Scoring inputs')}
                    </summary>
                    <div className='text-muted-foreground mt-1 text-[11px]'>
                      {t('Scoring inputs')} · {inputs.join(' · ')}
                    </div>
                  </details>
                ) : (
                  details.join(' · ') || '—'
                ),
                [
                  r.live_only ? t('Live only') : t('Saved'),
                  r.truncated && t('Incomplete'),
                ]
                  .filter(Boolean)
                  .join(' · '),
              ],
            }
          })}
        />
      )}
    </section>
  )
}
