import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import type { UpstreamAccount } from '@/features/operations/upstream-data'
import { toIntlLocale } from '@/i18n/languages'

import { ChannelTag, SuccessRate } from './channel-status'
import {
  type useMonitorBalances,
  formatMonitorBalance,
  hasMonitorBalance,
  isMonitorBalanceEligible,
} from './monitor-balance'
import { successRateColors } from './status-colors'
import type { ChannelMonitorChannelStats } from './types'

export function ChannelBalance({
  account,
  lastRequestAt,
  onRefresh,
  stacked = false,
}: {
  account?: UpstreamAccount
  lastRequestAt?: number
  stacked?: boolean
  onRefresh?: (id: number) => Promise<void>
}) {
  const { t, i18n } = useTranslation()
  const [pending, setPending] = useState(false)
  if (!account) return <>—</>
  const requestTime = new Date((lastRequestAt || 0) * 1000)
  const hours = Math.max(
    0,
    // eslint-disable-next-line react/purity -- Refresh request age with monitor updates without adding another timer.
    Math.floor((Date.now() / 1000 - (lastRequestAt || 0)) / 3600)
  )
  const recency =
    hours < 1 || !Number.isFinite(hours)
      ? t('Within the last hour')
      : new Intl.RelativeTimeFormat(toIntlLocale(i18n.language), {
          numeric: 'always',
        }).format(
          hours < 24 ? -hours : -Math.floor(hours / 24),
          hours < 24 ? 'hour' : 'day'
        )
  return (
    <span
      className={
        stacked
          ? 'grid min-w-0 justify-items-center gap-0.5 tabular-nums'
          : 'inline-flex flex-wrap items-center gap-1 align-middle tabular-nums'
      }
    >
      <span className='inline-flex max-w-full min-w-0 items-center gap-1 whitespace-nowrap'>
        <BalanceAmount account={account} />
        {onRefresh && account.status !== 'unsupported' && (
          <button
            type='button'
            aria-label={t('Update Balance')}
            title={t('Update Balance')}
            className='text-muted-foreground hover:text-primary focus-visible:ring-ring inline-grid size-5 shrink-0 place-items-center rounded focus-visible:ring-2'
            disabled={pending}
            onClick={async () => {
              setPending(true)
              try {
                await onRefresh(account.id)
              } finally {
                setPending(false)
              }
            }}
          >
            <RefreshCw
              aria-hidden
              className={pending ? 'size-3 motion-safe:animate-spin' : 'size-3'}
            />
          </button>
        )}
      </span>
      {!!lastRequestAt &&
        lastRequestAt > 0 &&
        Number.isFinite(requestTime.getTime()) &&
        hasMonitorBalance(account) && (
          <time
            className='text-muted-foreground max-w-full truncate text-xs'
            dateTime={requestTime.toISOString()}
            title={`${t('Last request')} · ${requestTime.toLocaleString(toIntlLocale(i18n.language))}`}
          >
            {!stacked && '· '}
            {t('Last request')} {recency}
          </time>
        )}
    </span>
  )
}

function BalanceAmount({ account }: { account: UpstreamAccount }) {
  const { t, i18n } = useTranslation()
  if (account.status === 'failed') {
    return <ChannelTag label={t('Failed')} tone='danger' />
  }
  if (account.unlimited) return <>{t('Unlimited')}</>
  if (!hasMonitorBalance(account)) {
    return account.status === 'pending' ? (
      <ChannelTag label={t('Pending')} tone='muted' />
    ) : (
      <span className='text-muted-foreground'>—</span>
    )
  }
  const amount = account.amount ?? 0
  let variant: 'success' | 'warning' | 'destructive'
  let color: string
  if (amount >= 20) {
    variant = 'success'
    color =
      'bg-green-100 text-green-800 dark:bg-green-950/50 dark:text-green-300'
  } else if (amount >= 10) {
    variant = 'warning'
    color =
      'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300'
  } else {
    variant = 'destructive'
    color = 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300'
  }
  return (
    <span className='inline-flex min-w-0 items-center gap-1'>
      <Badge
        data-balance-amount
        variant={variant}
        title={[
          formatMonitorBalance(
            amount,
            account.unit,
            toIntlLocale(i18n.language),
            false
          ),
          t('Balance updated'),
          new Date(account.read_at * 1000).toLocaleString(
            toIntlLocale(i18n.language)
          ),
        ].join(' · ')}
        className={`max-w-full min-w-0 rounded-[4px] px-1.5 align-middle text-xs font-medium tabular-nums ${color}`}
      >
        <span className='truncate'>
          {formatMonitorBalance(
            amount,
            account.unit,
            toIntlLocale(i18n.language)
          )}
        </span>
      </Badge>
      {account.status === 'stale' && (
        <ChannelTag label={t('Stale')} tone='warning' />
      )}
    </span>
  )
}
export function MonitorTrace({
  rows,
  compact = false,
}: {
  rows: ChannelMonitorChannelStats[]
  compact?: boolean
}) {
  const { t } = useTranslation()
  const points = Array.from({ length: 12 }, (_, index) => {
    let n = 0,
      success = 0
    for (const row of rows) {
      const bucket = row.trend?.find((b, i) => (b.index ?? i) === index)
      if (
        bucket?.total_count &&
        bucket.total_count > 0 &&
        Number.isFinite(bucket.success_rate)
      ) {
        n += bucket.total_count
        success += bucket.total_count * bucket.success_rate
      }
    }
    return n ? Math.max(0, Math.min(100, success / n)) : null
  })
  if (points.every((v) => v === null)) return compact ? null : <span>—</span>
  const floor = Math.max(0, Math.min(...points.map((v) => v ?? 100)) - 2)
  return (
    <svg
      role='img'
      aria-label={t('Last hour 5-minute trend')}
      viewBox='-5 -2 230 52'
      preserveAspectRatio='none'
      className={compact ? 'mx-auto mt-1 h-4 w-[72px]' : 'h-8 w-full'}
    >
      {points.map((v, i) => {
        if (v === null) return null
        const y = 44 - ((v - floor) * 40) / (100 - floor),
          x = i * 20,
          prev = points[i - 1]
        const prevY =
          prev == null ? null : 44 - ((prev - floor) * 40) / (100 - floor)
        const isEndpoint = points[i + 1] == null
        return (
          <g key={x} className={successRateColors(v).trace}>
            {prevY !== null && (
              <>
                <path
                  d={`M${x - 20} ${prevY}L${x} ${y}V48H${x - 20}Z`}
                  fill='currentColor'
                  opacity='0.1'
                />
                <line
                  x1={x - 20}
                  y1={prevY}
                  x2={x}
                  y2={y}
                  stroke='currentColor'
                  strokeLinecap='round'
                  strokeWidth='1.5'
                  vectorEffect='non-scaling-stroke'
                />
              </>
            )}
            <circle cx={x} cy={y} r={isEndpoint ? 4.5 : 2} fill='currentColor'>
              <title>{v.toFixed(1)}%</title>
            </circle>
          </g>
        )
      })}
    </svg>
  )
}
export function MonitorOverview({
  rows,
  balances,
  period,
  failed,
  abnormal,
  stamp,
  jump,
  filter,
}: {
  stamp: string
  jump: (tab: 'groups' | 'failed') => void
  filter: () => void
  rows: ChannelMonitorChannelStats[]
  balances: ReturnType<typeof useMonitorBalances>
  period: string
  failed: number
  abnormal: number
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const totals = new Map<string, number>()
  const balanceRows = rows.filter(isMonitorBalanceEligible)
  const accounts = balanceRows
    .map((r) => balances.accounts.get(r.channel_id))
    .filter((a): a is UpstreamAccount => !!a && hasMonitorBalance(a))
  for (const a of accounts) {
    totals.set(a.unit, (totals.get(a.unit) ?? 0) + (a.amount ?? 0))
  }
  const sorted = [...balanceRows].sort((a, b) => {
    const x = balances.accounts.get(a.channel_id),
      y = balances.accounts.get(b.channel_id)
    const hasX = !!x && hasMonitorBalance(x),
      hasY = !!y && hasMonitorBalance(y)
    if (!hasX && !hasY) return 0
    if (!hasX) return 1
    if (!hasY) return -1
    if (x.unit !== y.unit) return x.unit.localeCompare(y.unit)
    return (x.amount ?? 0) - (y.amount ?? 0)
  })
  const sum = (
    key:
      | 'recent_total_count'
      | 'recent_success_count'
      | 'total_count'
      | 'success_count'
  ) => rows.reduce((n, r) => n + Number(r[key] || 0), 0)
  const metrics = [
    {
      label: t('5-minute success rate'),
      total: sum('recent_total_count'),
      success: sum('recent_success_count'),
      failed: sum('recent_total_count') - sum('recent_success_count'),
    },
    {
      label: `${period} · ${t('Success Rate')}`,
      total: sum('total_count'),
      success: sum('success_count'),
      failed: sum('total_count') - sum('success_count'),
    },
  ]
  return (
    <div className='text-muted-foreground [&_strong]:text-foreground grid grid-cols-2 gap-2 text-xs @4xl:grid-cols-5 @5xl:gap-3 [&_button]:h-auto [&_button]:justify-start [&_button]:p-0 [&_button]:text-xs [&>[data-slot=card]]:min-w-0 [&>[data-slot=card]]:justify-between [&>[data-slot=card]]:gap-1.5 [&>[data-slot=card]]:p-3 [&>[data-slot=card]]:shadow-none @5xl:[&>[data-slot=card]]:px-4'>
      <Card>
        <Button variant='ghost' onClick={() => jump('groups')}>
          {t('Running channels')}
        </Button>
        <strong className='text-xl font-semibold tabular-nums'>
          {rows.filter((r) => r.channel_status === 1).length}{' '}
          <small className='text-muted-foreground text-sm'>
            / {rows.length}
          </small>
        </strong>
        <div className='flex flex-wrap gap-x-3'>
          <Button variant='ghost' onClick={filter}>
            {t('Failed channels')} {abnormal}
          </Button>
          <Button variant='ghost' onClick={() => jump('failed')}>
            {t('Failed models')} {failed}
          </Button>
        </div>
      </Card>
      {metrics.map((m) => (
        <Card key={m.label}>
          <span>{m.label}</span>
          <SuccessRate
            summary
            value={m.total ? (100 * m.success) / m.total : 0}
            total={m.total}
          />
          <span>
            {t('Requests')} {m.total.toLocaleString(locale)} · {t('Failed')}{' '}
            {m.failed.toLocaleString(locale)}
          </span>
        </Card>
      ))}
      <Card>
        <span className='text-muted-foreground block text-xs'>
          {t('Total upstream balance')}
        </span>
        {balances.allowed ? (
          <>
            <strong
              title={Array.from(totals, ([unit, value]) =>
                formatMonitorBalance(value, unit, locale, false)
              ).join(' · ')}
              className='flex flex-wrap items-baseline gap-x-2 text-base font-semibold tabular-nums @6xl:text-xl'
            >
              {totals.size
                ? Array.from(totals, ([unit, value]) => (
                    <span key={unit} className='max-w-full truncate'>
                      {formatMonitorBalance(value, unit, locale)}
                    </span>
                  ))
                : '—'}
            </strong>
            <Dialog>
              <DialogTrigger
                render={<Button size='sm' variant='link' className='h-6 p-0' />}
              >
                {t('Details')} · {accounts.length} / {balanceRows.length}
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('Total upstream balance')}</DialogTitle>
                  <DialogDescription>
                    {t('Accounts with a balance')} · {accounts.length} /{' '}
                    {balanceRows.length}
                  </DialogDescription>
                </DialogHeader>
                <ul className='max-h-[55vh] divide-y overflow-auto text-sm'>
                  {sorted.map((r) => (
                    <li
                      className='flex justify-between gap-3 py-2'
                      key={r.channel_id}
                    >
                      <span className='truncate'>
                        {r.channel_name} #{r.channel_id}
                      </span>
                      <span className='shrink-0 tabular-nums'>
                        <ChannelBalance
                          account={balances.accounts.get(r.channel_id)}
                          lastRequestAt={r.last_request_at ?? r.last_seen_at}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              </DialogContent>
            </Dialog>
            {balances.error && (
              <span role='alert' className='text-destructive block text-xs'>
                {t('Channel balance snapshots could not be loaded.')}
              </span>
            )}
          </>
        ) : (
          <span className='text-muted-foreground text-xs'>
            {t('Insufficient permissions')}
          </span>
        )}
      </Card>
      <Card className='col-span-2 @4xl:col-span-1'>
        {t('Last hour 5-minute trend')}
        <MonitorTrace rows={rows} />
        <span>
          {t('Updated at')} {stamp.split(' ').at(-1)}
        </span>
      </Card>
    </div>
  )
}
