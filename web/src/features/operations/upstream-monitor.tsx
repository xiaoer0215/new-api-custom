import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import {
  Bell,
  ChartLine,
  Download,
  ExternalLink,
  RefreshCw,
  ScanLine,
  Search,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { getChannelMonitorStatus } from '@/features/channel-monitor/api'
import { updateChannelBalance } from '@/features/channels/api'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { statusQueryOptions } from '@/lib/status-query'

import { AccountsFrame } from './accounts-frame'
import {
  beijingDay,
  exportAccounts,
  getMonitor,
  monitorPath,
  summarizeSamples,
  type UpstreamAccount,
} from './upstream-data'
import { UpstreamManagement } from './upstream-management'
import { UpstreamRate } from './upstream-rate'

const tabs = {
  overview: 'Overview',
  channels: 'Channels and credentials',
  groups: 'Channel groups',
  announcements: 'Announcements',
  keys: 'API Key',
  billing: 'Recharge / Redeem / Subscriptions',
}
const statuses: Record<string, string> = {
  ok: 'Healthy',
  stale: 'Stale',
  failed: 'Failed',
  pending: 'Pending',
  unsupported: 'Unsupported',
}
const empty =
  'text-muted-foreground rounded-lg border border-dashed p-5 text-center text-sm'
export function UpstreamMonitor() {
  const { t, i18n } = useTranslation()
  const { section: tab = 'overview' } = useSearch({
    from: '/_authenticated/admin/upstream-monitor',
  })
  const navigate = useNavigate()
  const cache = useQueryClient()
  const server = useQuery(statusQueryOptions)
  const enabled = server.data?.upstream_monitor_enabled === true
  const monitor = useQuery({
    queryKey: ['upstream-monitor', enabled],
    enabled: !!server.data,
    queryFn: () => getMonitor(enabled),
    refetchInterval: 60000,
  })
  const [keyword, setKeyword] = useState(''),
    [status, setStatus] = useState(''),
    [kind, setKind] = useState(''),
    [sort, setSort] = useState('balance')
  const [page, setPage] = useState(1),
    [days, setDays] = useState(7),
    [currency, setCurrency] = useState(''),
    [alertFilter, setAlertFilter] = useState('open')
  const [detail, setDetail] = useState<UpstreamAccount | null>(null),
    [threshold, setThreshold] = useState(''),
    [ruleEnabled, setRuleEnabled] = useState(false)
  const rows = monitor.data?.accounts ?? [],
    samples = monitor.data?.samples ?? [],
    rules = monitor.data?.rules ?? [],
    acks = monitor.data?.acks ?? []
  const dispatch = useQuery({
    queryKey: ['channel-monitor', 'channels-page'],
    queryFn: () => getChannelMonitorStatus({ window: '24h' }),
    enabled: !!server.data && tab === 'overview',
    staleTime: 30_000,
    refetchInterval: 30_000,
  })
  const exclusions = new Map<number, 'Disabled' | 'Excluded'>()
  for (const channel of dispatch.data?.data?.channels ?? []) {
    if (channel.channel_status !== 1) {
      exclusions.set(channel.channel_id, 'Disabled')
    } else if (
      channel.config_priority < 0 ||
      channel.effective_priority < 0 ||
      [
        'excluded',
        'manual_block',
        'manual_fuse',
        'rate_limit_429',
        'matched_block',
        'balance_insufficient',
        'empty_circuit',
        'standby_blocked',
      ].includes(channel.dispatch_mode)
    ) {
      exclusions.set(channel.channel_id, 'Excluded')
    }
  }
  const { days: trend, changes } = summarizeSamples(samples)
  const accountsById = new Map(rows.map((account) => [account.id, account]))
  const observedAccounts = new Set<number>()
  const latestGroups = new Map<number, string>()
  for (const sample of samples) {
    const account = accountsById.get(sample.channel_id)
    if (
      sample.rate != null &&
      account?.origin &&
      account.origin === sample.origin &&
      ['newapi', 'sub2api'].includes(account.kind)
    ) {
      observedAccounts.add(sample.channel_id)
    }
    if (sample.rate != null) {
      latestGroups.set(sample.channel_id, sample.group_name ?? '')
    }
  }
  const valid = rows.filter(
    (r) =>
      r.amount != null && r.status !== 'failed' && !r.unlimited && r.read_at > 0
  )
  const totals = new Map<string, number>()
  for (const r of valid) {
    totals.set(r.unit, (totals.get(r.unit) ?? 0) + (r.amount ?? 0))
  }
  const now = Date.now() / 1000
  const number = (n: number) =>
    n.toLocaleString(toIntlLocale(i18n.language), { maximumFractionDigits: 4 })
  const date = (n: number) =>
    n ? new Date(n * 1000).toLocaleString(toIntlLocale(i18n.language)) : '—'
  const money = (r: UpstreamAccount) => {
    if (r.unlimited) return t('Unlimited')
    return r.amount == null ? '—' : `${number(r.amount)} ${r.unit}`
  }
  const lastSample = samples.at(-1)?.sampled_at ?? 0
  const alerts = valid.filter((r) => {
    const amount = r.amount
    if (amount == null) return false
    return (
      amount <= 0 ||
      rules.some(
        (rule) =>
          rule.enabled &&
          rule.channel_id === r.id &&
          rule.unit === r.unit &&
          amount <= rule.threshold
      )
    )
  })
  const acknowledged = (r: UpstreamAccount) =>
    acks.some((a) => a.channel_id === r.id && a.read_at === r.read_at)
  const activeAlerts = alerts.filter((r) => !acknowledged(r))
  const showAlerts = alerts.filter(
    (r) =>
      alertFilter === 'all' || acknowledged(r) === (alertFilter === 'acked')
  )
  const attention = rows
    .filter(
      (r) =>
        !exclusions.has(r.id) &&
        ['failed', 'stale', 'unsupported'].includes(r.status)
    )
    .sort(
      (a, b) =>
        ['failed', 'unsupported', 'stale'].indexOf(a.status) -
        ['failed', 'unsupported', 'stale'].indexOf(b.status)
    )
  const units = [...new Set(trend.map((p) => p.unit))]
  const unit = units.includes(currency) ? currency : units[0]
  const points = trend.filter(
    (p) => p.unit === unit && p.day >= beijingDay(now - (days - 1) * 86400)
  )
  const peak = Math.max(1, ...points.map((p) => Math.max(p.balance, p.spend)))
  const filtered = rows.filter(
    (r) =>
      (!status || r.status === status) &&
      (!kind || r.kind === kind) &&
      [r.id, r.name, r.remark]
        .join(' ')
        .toLowerCase()
        .includes(keyword.trim().toLowerCase())
  )
  filtered.sort((a, b) => {
    const availability =
      Number(exclusions.has(a.id)) - Number(exclusions.has(b.id))
    if (availability) return availability
    if (sort === 'balance') {
      const knownA = !a.unlimited && a.amount != null
      const knownB = !b.unlimited && b.amount != null
      if (knownA !== knownB) return knownA ? -1 : 1
      return (
        a.unit.localeCompare(b.unit) ||
        (knownA && knownB ? (a.amount ?? 0) - (b.amount ?? 0) : 0) ||
        a.id - b.id
      )
    }
    return sort === 'recent' ? b.read_at - a.read_at : a.id - b.id
  })
  const pages = Math.max(1, Math.ceil(filtered.length / 20)),
    visiblePage = Math.min(page, pages)
  const mutation = useMutation({
    mutationFn: async (action: () => Promise<unknown>) => action(),
    onSuccess: () => {
      void monitor.refetch()
      toast.success(t('Saved'))
    },
  })
  const open = (r: UpstreamAccount) => {
    const rule = rules.find((x) => x.channel_id === r.id)
    setDetail(r)
    setThreshold(String(rule?.threshold ?? 0))
    setRuleEnabled(!!rule?.enabled)
  }
  const hdr = [
    t('ID'),
    t('Name'),
    t('Platform'),
    t('Balance'),
    t('Currency'),
    t('Upstream rate'),
    t('Last balance update'),
  ]
  const counts = (s: string) => rows.filter((r) => r.status === s).length
  const today = trend.filter((p) => p.day === beijingDay(now))
  const weekly = new Map<string, number>()
  for (const p of trend) {
    if (p.day >= beijingDay(now - 6 * 86400)) {
      weekly.set(p.unit, (weekly.get(p.unit) ?? 0) + p.spend)
    }
  }
  const formattedAmount = (amount: number, unit: string) => {
    const symbols: Record<string, string> = {
      USD: '$',
      EUR: '€',
      GBP: '£',
      CNY: '¥',
    }
    const value = amount.toLocaleString(toIntlLocale(i18n.language), {
      minimumFractionDigits: Math.abs(amount) < 1000 ? 2 : 0,
      maximumFractionDigits: Math.abs(amount) < 1000 ? 4 : 2,
    })
    return symbols[unit] ? symbols[unit] + value : `${value} ${unit}`
  }
  const metrics = [
    [
      t('Total upstream balance'),
      [...totals].map(([u, n]) => formattedAmount(n, u)).join(' · ') || '—',
      `${valid.length} / ${rows.length} ${t('Accounts with a balance')}`,
    ],
    [
      t('Spend today (estimated)'),
      today.map((p) => formattedAmount(p.spend, p.unit)).join(' · ') || '—',
      weekly.size
        ? `${t('Last 7 days')} ${[...weekly].map(([u, n]) => formattedAmount(n, u)).join(' · ')}`
        : t('Derived from balance drops, top-ups excluded'),
    ],
    [t('Open alerts'), enabled ? activeAlerts.length : '—', t('Low balance')],
    [
      t('Data health'),
      `${counts('ok')} / ${rows.length}`,
      [
        `${t('Stale')} ${counts('stale')}`,
        `${t('Failed')} ${counts('failed')}`,
        `${t('Unsupported')} ${counts('unsupported')}`,
      ].join(' · '),
    ],
    [
      t('Rate coverage'),
      enabled
        ? rows.filter((r) => r.rate != null || observedAccounts.has(r.id))
            .length
        : '—',
      t('Upstream rate'),
    ],
    [
      t('Rate changes in 24h'),
      enabled ? changes.filter((r) => r.sampled_at >= now - 86400).length : '—',
      `${t('Last sample')} ${date(lastSample)}`,
    ],
  ]
  return (
    <AccountsFrame
      actions={
        tab === 'overview' && (
          <div className='flex flex-wrap gap-2'>
            <Button
              tone='info'
              variant='outline'
              size='sm'
              disabled={!monitor.data}
              onClick={() => exportAccounts(filtered, hdr)}
            >
              <Download />
              {t('Export CSV')}
            </Button>
            <Button
              variant='outline'
              size='sm'
              disabled={monitor.isFetching}
              onClick={async () => {
                await cache.invalidateQueries({
                  queryKey: ['upstream-key-rate'],
                })
                await Promise.all([monitor.refetch(), dispatch.refetch()])
              }}
            >
              <RefreshCw />
              {t('Refresh')}
            </Button>
            <Button
              size='sm'
              disabled={!enabled || !monitor.data || mutation.isPending}
              onClick={() =>
                mutation.mutate(async () =>
                  requireServerSuccess(
                    (await api.post(`${monitorPath}/sample`)).data
                  )
                )
              }
            >
              <ScanLine />
              {t('Record current snapshots')}
            </Button>
          </div>
        )
      }
      toolbar={
        tab === 'overview' && (
          <div className='flex flex-wrap items-center gap-2'>
            <div className='relative w-full sm:mr-auto sm:w-64'>
              <Search
                aria-hidden='true'
                className='text-muted-foreground pointer-events-none absolute start-2.5 top-2 z-10 size-4'
              />
              <Input
                className='bg-background h-8 w-full ps-9'
                aria-label={t('Search name, note, or ID')}
                placeholder={t('Search name, note, or ID')}
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value)
                  setPage(1)
                }}
              />
            </div>
            <NativeSelect
              aria-label={t('Status')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                setPage(1)
              }}
            >
              <option value=''>{t('All statuses')}</option>
              {Object.entries(statuses).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(v)}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label={t('Platform')}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value)
                setPage(1)
              }}
            >
              <option value=''>{t('All platforms')}</option>
              <option value='newapi'>New API</option>
              <option value='sub2api'>Sub2API</option>
            </NativeSelect>
            <NativeSelect
              aria-label={t('Sort')}
              value={sort}
              onChange={(e) => {
                setSort(e.target.value)
                setPage(1)
              }}
            >
              <option value='id'>ID</option>
              <option value='recent'>{t('Last balance update')}</option>
              <option value='balance'>{t('Balance')}</option>
            </NativeSelect>
          </div>
        )
      }
    >
      <Tabs
        className='min-w-0 gap-4'
        value={tab}
        onValueChange={(v) =>
          void navigate({
            to: '/admin/upstream-monitor',
            search: { section: v === 'overview' ? undefined : String(v) },
          })
        }
      >
        <TabsList
          wrap
          className='w-full justify-start gap-1 rounded-lg border bg-transparent p-1'
        >
          {Object.entries(tabs).map(([v, label]) => (
            <TabsTrigger key={v} value={v} className='h-8 flex-none px-3'>
              {t(label)}
            </TabsTrigger>
          ))}
        </TabsList>
        {monitor.isError && (
          <p role='alert' className='text-destructive'>
            {t('Channel balance snapshots could not be loaded.')}
          </p>
        )}
        {server.data && !enabled && (
          <p className='text-muted-foreground text-sm'>
            {t(
              'Update the backend to enable upstream management and snapshot history.'
            )}
          </p>
        )}
        <TabsContent value='overview' className='min-w-0 space-y-4'>
          <section className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
            {metrics.map(([label, value, note]) => (
              <Card
                className='gap-2 rounded-md border p-4 shadow-xs ring-0'
                key={label}
              >
                <p className='text-muted-foreground text-xs font-medium'>
                  {label}
                </p>
                <strong className='text-2xl tabular-nums'>
                  {monitor.data ? value : '—'}
                </strong>
                <p className='text-muted-foreground text-xs'>{note}</p>
              </Card>
            ))}
          </section>
          {!!attention.length && (
            <Card className='gap-3 p-4'>
              <h3 className='font-semibold'>{t('Needs attention')}</h3>
              <div className='flex flex-wrap gap-2'>
                {attention.slice(0, 8).map((r) => (
                  <Button
                    variant='outline'
                    size='sm'
                    key={r.id}
                    onClick={() => open(r)}
                  >
                    {r.name} · {t(statuses[r.status])}
                  </Button>
                ))}
              </div>
            </Card>
          )}
          <Card className='gap-3 p-4'>
            <header className='flex flex-wrap items-center justify-between gap-2'>
              <div>
                <h3 className='font-semibold'>
                  {t('Balance and spend trend')}
                </h3>
                <p className='text-muted-foreground text-xs'>
                  {t('Daily closing balance (UTC+8)')}
                </p>
              </div>
              <div className='flex flex-wrap items-center gap-1'>
                {units.length > 1 && (
                  <NativeSelect
                    aria-label={t('Currency')}
                    value={unit}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    {units.map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </NativeSelect>
                )}
                {[7, 14, 30].map((n) => (
                  <Button
                    key={n}
                    size='sm'
                    aria-pressed={days === n}
                    variant={days === n ? 'secondary' : 'ghost'}
                    onClick={() => setDays(n)}
                  >
                    {n}d
                  </Button>
                ))}
              </div>
            </header>
            {points.length ? (
              <div>
                <svg
                  viewBox='0 0 600 145'
                  className='h-44 w-full'
                  role='img'
                  aria-label={t('Balance and spend trend')}
                >
                  {points.map((p, i) => {
                    const x = 18 + (i * 564) / Math.max(1, points.length - 1)
                    return (
                      <g key={p.day}>
                        <rect
                          x={x - 4}
                          y={120 - (p.spend / peak) * 105}
                          width={8}
                          height={(p.spend / peak) * 105}
                          className='fill-(--status-caution)/60'
                        />
                        <circle
                          cx={x}
                          cy={120 - (p.balance / peak) * 105}
                          r={2}
                          className='fill-(--status-good)'
                        />
                        {i % Math.ceil(points.length / 7) === 0 && (
                          <text
                            x={x}
                            y={140}
                            textAnchor='middle'
                            className='fill-current text-[10px]'
                          >
                            {p.day.slice(5)}
                          </text>
                        )}
                        <title>
                          {p.day} · {t('Balance')} {number(p.balance)} ·{' '}
                          {t('Spend')} {number(p.spend)} {p.unit}
                        </title>
                      </g>
                    )
                  })}
                  <polyline
                    fill='none'
                    strokeWidth='2'
                    className='stroke-(--status-good)'
                    points={points
                      .map(
                        (p, i) =>
                          `${
                            18 + (i * 564) / Math.max(1, points.length - 1)
                          },${120 - (p.balance / peak) * 105}`
                      )
                      .join(' ')}
                  />
                </svg>
                <div className='text-muted-foreground mt-2 flex flex-wrap items-center gap-4 text-xs'>
                  <span className='inline-flex items-center gap-1'>
                    <span
                      aria-hidden
                      className='h-0.5 w-4 bg-(--status-good)'
                    />
                    {t('Balance')} ({unit})
                  </span>
                  <span className='inline-flex items-center gap-1'>
                    <span
                      aria-hidden
                      className='h-2 w-3 rounded-sm bg-(--status-caution)/60'
                    />
                    {t('Spend')} ({unit})
                  </span>
                </div>
              </div>
            ) : (
              <p className={empty}>{t('No data yet')}</p>
            )}
          </Card>
          <Card className='gap-3 p-4'>
            <header className='flex items-center justify-between'>
              <h3 className='font-semibold'>{t('Alerts')}</h3>
              <NativeSelect
                value={alertFilter}
                aria-label={t('Status')}
                onChange={(e) => setAlertFilter(e.target.value)}
              >
                {[
                  ['open', 'Open alerts'],
                  ['acked', 'Resolved'],
                  ['all', 'All'],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {t(l)}
                  </option>
                ))}
              </NativeSelect>
            </header>
            {showAlerts.length ? (
              showAlerts.map((r) => (
                <div
                  className='flex flex-wrap items-center justify-between gap-2 border-t pt-2'
                  key={r.id}
                >
                  <span>
                    {r.name} · {money(r)}
                  </span>
                  {!acknowledged(r) && (
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={!enabled || mutation.isPending}
                      onClick={() =>
                        mutation.mutate(async () =>
                          requireServerSuccess(
                            (
                              await api.put(`${monitorPath}/alerts/ack`, {
                                channel_id: r.id,
                                read_at: r.read_at,
                              })
                            ).data
                          )
                        )
                      }
                    >
                      {t('Mark as resolved')}
                    </Button>
                  )}
                </div>
              ))
            ) : (
              <p className={empty}>{t('No alerts for this filter')}</p>
            )}
          </Card>

          <Table className='console-table [&_td]:text-center'>
            <TableHeader>
              <TableRow>
                {[
                  'Account',
                  'Balance',
                  'Status',
                  'Upstream rate',
                  'Plan quota',
                  'Last sample',
                  'Actions',
                ].map((l) => (
                  <TableHead key={l}>{t(l)}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered
                .slice((visiblePage - 1) * 20, visiblePage * 20)
                .map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      {r.origin?.startsWith('https://') ? (
                        <a
                          href={r.origin}
                          target='_blank'
                          rel='noopener noreferrer'
                          className='text-primary inline-flex items-center gap-1 font-semibold hover:underline'
                        >
                          {r.name}
                          <ExternalLink
                            className='size-3.5 shrink-0'
                            aria-hidden
                          />
                        </a>
                      ) : (
                        <strong>{r.name}</strong>
                      )}
                      <p className='text-muted-foreground text-xs'>
                        #{r.id} · {r.kind || '—'} {r.remark}
                        {exclusions.has(r.id) && (
                          <> · {t(exclusions.get(r.id) ?? 'Excluded')}</>
                        )}
                      </p>
                    </TableCell>
                    <TableCell>
                      {money(r)}
                      <p className='text-muted-foreground text-xs'>
                        {date(r.read_at)}
                      </p>
                    </TableCell>
                    <TableCell>{t(statuses[r.status])}</TableCell>
                    <TableCell>
                      <UpstreamRate account={r} />
                    </TableCell>
                    <TableCell>
                      {r.limits?.length
                        ? r.limits.map((w) => (
                            <p
                              key={`${JSON.stringify(w.name)}/${w.unit ?? ''}`}
                            >
                              {typeof w.name === 'string'
                                ? w.name
                                : w.name[i18n.language] ||
                                  w.name.en ||
                                  Object.values(w.name)[0]}{' '}
                              · {number(w.used)} / {number(w.limit)} {w.unit}
                            </p>
                          ))
                        : r.windows || '—'}
                    </TableCell>
                    <TableCell>
                      {date(
                        [...samples]
                          .reverse()
                          .find((s) => s.channel_id === r.id)
                          ?.sampled_at ?? 0
                      )}
                    </TableCell>
                    <TableCell>
                      <div className='flex gap-1'>
                        {[
                          [Bell, 'Alert settings'],
                          [ChartLine, 'Details'],
                          [ScanLine, 'Read now'],
                        ].map(([IconRaw, l]) => {
                          const Icon = IconRaw as typeof Bell
                          return (
                            <Button
                              size='icon-sm'
                              variant='ghost'
                              key={String(l)}
                              aria-label={t(String(l))}
                              title={t(String(l))}
                              disabled={
                                mutation.isPending ||
                                (!enabled && l === 'Alert settings')
                              }
                              onClick={() =>
                                l === 'Read now'
                                  ? mutation.mutate(async () =>
                                      requireServerSuccess(
                                        await updateChannelBalance(r.id)
                                      )
                                    )
                                  : open(r)
                              }
                            >
                              <Icon />
                            </Button>
                          )
                        })}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              {!filtered.length && (
                <TableRow>
                  <TableCell colSpan={7} className='text-center'>
                    {monitor.isPending
                      ? t('Loading…')
                      : t('No channels found.')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          <div className='flex items-center justify-end gap-2'>
            <Button
              size='sm'
              variant='ghost'
              disabled={visiblePage === 1}
              onClick={() => setPage(visiblePage - 1)}
            >
              {t('Previous')}
            </Button>
            {visiblePage} / {pages}
            <Button
              size='sm'
              variant='ghost'
              disabled={visiblePage === pages}
              onClick={() => setPage(visiblePage + 1)}
            >
              {t('Next')}
            </Button>
          </div>
          <details className='bg-card rounded-lg border p-4'>
            <summary className='cursor-pointer font-semibold'>
              {t('Rate change history')} ·{' '}
              {changes.filter((s) => s.sampled_at >= now - 7 * 86400).length}
            </summary>
            {changes
              .filter((s) => s.sampled_at >= now - 7 * 86400)
              .map((s) => {
                const account = accountsById.get(s.channel_id)
                const group =
                  s.group_name ||
                  (!s.channel_name && latestGroups.get(s.channel_id))
                return (
                  <div
                    className='flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t py-2 text-sm'
                    key={`${s.channel_id}-${s.sampled_at}`}
                  >
                    <time className='text-muted-foreground'>
                      {date(s.sampled_at)}
                    </time>
                    <strong className='break-all'>
                      #{s.channel_id} {s.channel_name || account?.name}
                    </strong>
                    <span className='break-all'>
                      {s.origin || account?.origin}
                    </span>
                    <span>
                      {t(
                        s.group_name || s.channel_name
                          ? 'Group'
                          : 'Current group'
                      )}{' '}
                      · {group || t('Not recorded')}
                    </span>
                    <span className='whitespace-nowrap tabular-nums'>
                      ×{s.from} → ×{s.rate}
                    </span>
                  </div>
                )
              })}
          </details>
        </TabsContent>
        {Object.keys(tabs)
          .filter((v) => v !== 'overview')
          .map((v) => (
            <TabsContent key={v} value={v}>
              <UpstreamManagement tab={v} accounts={rows} enabled={enabled} />
            </TabsContent>
          ))}
      </Tabs>
      <Dialog
        open={!!detail}
        onOpenChange={(v) => {
          if (!v) setDetail(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{detail?.name}</DialogTitle>
          </DialogHeader>
          {detail && (
            <>
              <p>
                {t('Balance')} · {money(detail)} · {date(detail.read_at)}
              </p>
              <details className='max-h-48 overflow-y-auto'>
                <summary>{t('History')}</summary>
                {samples
                  .filter((s) => s.channel_id === detail.id)
                  .slice(-24)
                  .reverse()
                  .map((s) => (
                    <p
                      className='text-muted-foreground text-xs'
                      key={s.sampled_at}
                    >
                      {date(s.sampled_at)} ·{' '}
                      {s.amount == null ? '—' : number(s.amount)} {s.unit}
                    </p>
                  ))}
              </details>
              <h3>{t('Alert settings')}</h3>
              <label className='flex items-center gap-2'>
                <input
                  type='checkbox'
                  checked={ruleEnabled}
                  onChange={(e) => setRuleEnabled(e.target.checked)}
                />
                {t('Low balance')}
              </label>
              <label>
                {t('Threshold')} ({detail.unit})
                <Input
                  type='number'
                  min={0}
                  step='any'
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                />
              </label>
              <Button
                disabled={
                  !enabled ||
                  mutation.isPending ||
                  !threshold ||
                  Number(threshold) < 0
                }
                onClick={() =>
                  mutation.mutate(async () => {
                    requireServerSuccess(
                      (
                        await api.put(`${monitorPath}/alerts/rule`, {
                          channel_id: detail.id,
                          unit: detail.unit,
                          threshold: Number(threshold),
                          enabled: ruleEnabled,
                        })
                      ).data
                    )
                    setDetail(null)
                  })
                }
              >
                {t('Save')}
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </AccountsFrame>
  )
}
