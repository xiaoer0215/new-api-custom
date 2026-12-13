import { useTranslation } from 'react-i18next'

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

import {
  type useMonitorBalances,
  formatMonitorBalance,
  hasMonitorBalance,
} from './monitor-balance'
import type { ChannelMonitorChannelStats } from './types'

export function ChannelBalance({ account }: { account?: UpstreamAccount }) {
  const { t, i18n } = useTranslation()
  if (!account) return <>—</>
  if (account.status === 'failed') {
    return <span className='text-destructive'>{t('Failed')}</span>
  }
  if (account.unlimited) return <>{t('Unlimited')}</>
  if (!hasMonitorBalance(account)) {
    return (
      <span className='text-muted-foreground'>
        {account.status === 'pending' ? t('Pending') : '—'}
      </span>
    )
  }
  const amount = account.amount ?? 0
  return (
    <span
      title={new Date(account.read_at * 1000).toLocaleString(
        toIntlLocale(i18n.language)
      )}
      className={amount <= 0 ? 'text-destructive' : ''}
    >
      {formatMonitorBalance(amount, account.unit, toIntlLocale(i18n.language))}
      {account.status === 'stale' && ` · ${t('Stale')}`}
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
      if (bucket?.total_count) {
        n += bucket.total_count
        success += bucket.total_count * bucket.success_rate
      }
    }
    return n ? success / n : null
  })
  if (points.every((v) => v === null)) return compact ? null : <span>—</span>
  const floor = Math.max(0, Math.min(...points.map((v) => v ?? 100)) - 2)
  return (
    <svg
      role='img'
      aria-label={t('Last hour 5-minute trend')}
      viewBox='0 0 220 48'
      preserveAspectRatio='none'
      className={
        compact
          ? 'text-muted-foreground mt-1 h-4 w-16'
          : 'h-8 w-full text-emerald-600'
      }
    >
      {points.map((v, i) => {
        if (v === null) return null
        const y = 44 - ((v - floor) * 40) / (100 - floor),
          x = i * 20,
          prev = points[i - 1]
        return (
          <g key={x}>
            {prev != null && (
              <line
                x1={x - 20}
                y1={44 - ((prev - floor) * 40) / (100 - floor)}
                x2={x}
                y2={y}
                stroke='currentColor'
                strokeWidth='1.5'
                vectorEffect='non-scaling-stroke'
              />
            )}
            <circle cx={x} cy={y} r='2' fill='currentColor'>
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
  const accounts = rows
    .map((r) => balances.accounts.get(r.channel_id))
    .filter((a): a is UpstreamAccount => !!a && hasMonitorBalance(a))
  for (const a of accounts) {
    totals.set(a.unit, (totals.get(a.unit) ?? 0) + (a.amount ?? 0))
  }
  const sorted = [...rows].sort((a, b) => {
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
    <div className='text-muted-foreground [&_strong]:text-foreground grid grid-cols-2 gap-2 text-xs @4xl:grid-cols-5 [&_button]:h-auto [&_button]:justify-start [&_button]:p-0 [&_button]:text-xs [&>[data-slot=card]]:min-w-0 [&>[data-slot=card]]:justify-between [&>[data-slot=card]]:gap-1.5 [&>[data-slot=card]]:rounded-[.3rem] [&>[data-slot=card]]:p-3 [&>[data-slot=card]]:shadow-none'>
      <Card>
        <Button variant='ghost' onClick={() => jump('groups')}>
          {t('Running channels')}
        </Button>
        <strong className='text-[22px]'>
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
          <div className='flex items-center gap-2'>
            <strong className='block text-xl font-semibold tabular-nums'>
              {m.total ? `${((100 * m.success) / m.total).toFixed(1)}%` : '—'}
            </strong>
            <div className='bg-muted h-1 w-12 rounded-xs'>
              <div
                className={
                  m.success < m.total * 0.9
                    ? 'bg-destructive h-full'
                    : 'h-full bg-emerald-600'
                }
                style={{
                  width: m.total ? `${(100 * m.success) / m.total}%` : 0,
                }}
              />
            </div>
          </div>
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
            <strong className='block text-base font-semibold [overflow-wrap:anywhere] tabular-nums @6xl:text-xl'>
              {Array.from(totals, ([unit, value]) =>
                formatMonitorBalance(value, unit, locale)
              ).join(' · ') || '—'}
            </strong>
            <Dialog>
              <DialogTrigger
                render={<Button size='sm' variant='link' className='h-6 p-0' />}
              >
                {t('Details')} · {accounts.length} / {rows.length}
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('Total upstream balance')}</DialogTitle>
                  <DialogDescription>
                    {t('Accounts with a balance')} · {accounts.length} /{' '}
                    {rows.length}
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
