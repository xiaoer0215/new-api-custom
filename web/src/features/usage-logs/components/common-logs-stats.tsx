/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { Eye, EyeOff, ListOrdered, Wallet } from 'lucide-react'
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  textColorMap,
  dotColorMap,
  type StatusVariant,
} from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatLogQuota } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { getLogStats, getUserLogStats } from '../api'
import {
  accountRemaining,
  logRangePreset,
  usageSummary,
} from '../lib/usage-summary'
import { buildApiParams } from '../lib/utils'
import { useLogsViewScope, useUsageLogsContext } from './usage-logs-provider'

const route = getRouteApi('/_authenticated/usage-logs/$section')
type Metric = 'quota' | 'count' | 'tokens'

function Trend({
  points,
  daily,
}: {
  daily: boolean
  points: ReturnType<typeof usageSummary>['points']
}) {
  const { t, i18n } = useTranslation()
  const [metric, setMetric] = useState<Metric>('quota')
  const [hover, setHover] = useState<number>()
  const gradient = useId()
  const options = {
    quota: t('Cost'),
    count: t('Requests'),
    tokens: t('Tokens'),
  }
  const labels = {
    quota: t('Cost trend'),
    count: t('Request trend'),
    tokens: t('Token trend'),
  }
  const peak = points.reduce((n, p) => Math.max(n, p[metric]), 1)
  const start = points[0]?.at || 0
  const duration = (points.at(-1)?.at || 0) - start
  const x = (at: number) =>
    duration ? 4 + ((at - start) / duration) * 592 : 300
  const y = (v: number) => 118 - (v / peak) * 100
  const path = points
    .map((p, i) => {
      const previous = points[i - 1]
      if (!previous) return `M ${x(p.at)} ${y(p[metric])}`
      const mid = (x(previous.at) + x(p.at)) / 2
      return `C ${mid} ${y(previous[metric])} ${mid} ${y(p[metric])} ${x(p.at)} ${y(p[metric])}`
    })
    .join(' ')
  const selected = hover === undefined ? undefined : points[hover]
  let timeOptions: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }
  if (daily) timeOptions = { month: '2-digit', day: '2-digit' }
  else if (duration >= 86400) {
    timeOptions = { month: '2-digit', day: '2-digit', hour: '2-digit' }
  }
  const time = new Intl.DateTimeFormat(toIntlLocale(i18n.language), timeOptions)
  return (
    <div className='flex min-h-36 min-w-0 flex-col'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-sm font-semibold'>{labels[metric]}</h2>
        <div className='flex gap-3 text-xs'>
          {(Object.keys(options) as Metric[]).map((k) => (
            <button
              type='button'
              key={k}
              aria-pressed={metric === k}
              onClick={() => setMetric(k)}
              className={cn(
                'border-b-2 pb-1',
                metric === k
                  ? 'border-primary text-primary'
                  : 'text-muted-foreground border-transparent'
              )}
            >
              {options[k]}
            </button>
          ))}
        </div>
      </div>
      {!points.length ? (
        <span className='text-muted-foreground m-auto text-sm'>
          {t('No data')}
        </span>
      ) : (
        <div className='relative flex min-h-32 flex-1 flex-col justify-end'>
          {selected && (
            <div
              className='bg-popover text-popover-foreground pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-md border px-2.5 py-1.5 text-xs whitespace-nowrap shadow-sm'
              style={{
                left: `clamp(5rem, ${x(selected.at) / 6}%, calc(100% - 5rem))`,
              }}
            >
              {time.format(selected.at * 1000)} ·{' '}
              {metric === 'quota'
                ? formatLogQuota(selected.quota)
                : selected[metric].toLocaleString()}
            </div>
          )}
          <svg
            role='img'
            aria-label={labels[metric]}
            className='text-primary h-32 w-full overflow-visible'
            viewBox='0 0 600 124'
            preserveAspectRatio='none'
            tabIndex={0}
            onFocus={() => setHover(points.length - 1)}
            onBlur={() => setHover(undefined)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') {
                return
              }
              event.preventDefault()
              const offset = event.key === 'ArrowRight' ? 1 : -1
              setHover(
                Math.max(0, Math.min(points.length - 1, (hover ?? 0) + offset))
              )
            }}
            onPointerLeave={() => setHover(undefined)}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const cursor = ((e.clientX - rect.left) / rect.width) * 600
              setHover(
                points.reduce(
                  (best, p, i) =>
                    Math.abs(x(p.at) - cursor) <
                    Math.abs(x(points[best].at) - cursor)
                      ? i
                      : best,
                  0
                )
              )
            }}
          >
            <defs>
              <linearGradient id={gradient} x1='0' y1='0' x2='0' y2='1'>
                <stop stopColor='currentColor' stopOpacity='.22' />
                <stop offset='1' stopColor='currentColor' stopOpacity='.015' />
              </linearGradient>
            </defs>
            {[15, 49, 84, 118].map((y) => (
              <line
                key={y}
                x1='0'
                x2='600'
                y1={y}
                y2={y}
                stroke='var(--border)'
                strokeDasharray='4 4'
              />
            ))}
            {points.length > 1 && (
              <>
                <path
                  d={`${path} L 596 118 L 4 118 Z`}
                  fill={`url(#${gradient})`}
                />
                <path
                  fill='none'
                  d={path}
                  stroke='currentColor'
                  strokeWidth='2'
                  vectorEffect='non-scaling-stroke'
                  strokeLinejoin='round'
                />
              </>
            )}
            {selected && (
              <line
                x1={x(selected.at)}
                x2={x(selected.at)}
                y1='5'
                y2='118'
                stroke='currentColor'
                strokeDasharray='3 3'
                strokeOpacity='.55'
                vectorEffect='non-scaling-stroke'
              />
            )}
          </svg>
          <div
            aria-hidden
            className='pointer-events-none absolute bottom-[16.5px] h-32 w-full'
          >
            {points.map((point, i) => {
              const active = i === hover || points.length === 1
              if (!active && points.length > 31 && i !== points.length - 1) {
                return null
              }
              return (
                <span
                  key={point.at}
                  className={cn(
                    'border-primary bg-card absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2',
                    active
                      ? 'bg-primary border-card ring-primary/20 size-2.5 ring-4'
                      : 'size-1.5'
                  )}
                  style={{
                    left: `${x(point.at) / 6}%`,
                    top: `${(100 * y(point[metric])) / 124}%`,
                  }}
                />
              )
            })}
          </div>
          <div className='text-muted-foreground flex justify-between gap-1 text-[11px] tabular-nums'>
            {points
              .filter(
                (_, i) =>
                  i === points.length - 1 ||
                  i %
                    Math.max(
                      1,
                      Math.ceil(
                        (points.length - 1) / (duration >= 86400 ? 2 : 4)
                      )
                    ) ===
                    0
              )
              .map((p) => (
                <span key={p.at}>{time.format(p.at * 1000)}</span>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ModelCosts({
  models,
}: {
  models: ReturnType<typeof usageSummary>['models']
}) {
  const { t } = useTranslation()
  const render = (model: (typeof models)[number]) => {
    const provider = resolveModelProvider(model.name)
    return (
      <div key={model.name} className='flex items-center gap-2 text-[13px]'>
        <span className='grid size-5 shrink-0 place-items-center'>
          {provider?.icon ? getLobeIcon(provider.icon, 18) : '·'}
        </span>
        <span className='min-w-0 flex-1 truncate' title={model.name}>
          {model.name}
        </span>
        <span className='tabular-nums' title={formatLogQuota(model.cost)}>
          {model.percent.toFixed(1)}%
        </span>
      </div>
    )
  }
  return (
    <section className='flex min-w-0 flex-col gap-3'>
      <div className='flex items-center justify-between gap-2'>
        <h2 className='text-sm font-semibold'>{t('Cost by model')}</h2>
        <Dialog>
          <DialogTrigger
            render={
              <Button
                variant='ghost'
                size='xs'
                className='text-muted-foreground'
                disabled={!models.length}
              />
            }
          >
            <ListOrdered />
            {t('All')}
          </DialogTrigger>
          <DialogContent className='sm:max-w-md'>
            <DialogHeader>
              <DialogTitle>{t('Cost by model')}</DialogTitle>
            </DialogHeader>
            <div className='grid max-h-[60dvh] gap-4 overflow-auto'>
              {models.map(render)}
            </div>
          </DialogContent>
        </Dialog>
      </div>
      {models.length ? (
        models.slice(0, 4).map(render)
      ) : (
        <span className='text-muted-foreground m-auto text-sm'>
          {t('No data')}
        </span>
      )}
    </section>
  )
}

function UsageAmount({
  quota,
  sensitiveVisible,
  formatted,
}: {
  quota?: number
  sensitiveVisible: boolean
  formatted: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const full = useRef<HTMLSpanElement>(null)
  const short = useRef<HTMLSpanElement>(null)
  const candidate =
    sensitiveVisible && quota != null
      ? formatQuotaWithCurrency(quota, { compact: true, locale: 'en-US' })
      : ''
  // Intl compact notation also rounds very small amounts. Only accept a
  // genuine K/M/B/T abbreviation, keeping all decimals for small charges.
  const compact = /\d[KMBT]$/.test(candidate) ? candidate : ''
  useLayoutEffect(() => {
    const container = box.current
    const amount = full.current
    const abbreviated = short.current
    if (!container || !amount) return
    const fit = () => {
      const width = container.clientWidth
      if (!width) return
      container.style.fontSize = '33px'
      amount.hidden = false
      if (abbreviated) abbreviated.hidden = true
      let textWidth = amount.offsetWidth
      if (abbreviated && textWidth * 26 > width * 33) {
        amount.hidden = true
        abbreviated.hidden = false
        textWidth = abbreviated.offsetWidth
      }
      if (textWidth > width) {
        container.style.fontSize = `${Math.max(14, Math.floor((33 * width) / textWidth))}px`
      }
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(container)
    return () => observer.disconnect()
  }, [compact, formatted, sensitiveVisible])

  function amountParts(value: string) {
    const parts = value.match(/^([^\d-]*)([\d, -]+\.?)(.*)$/)
    if (!parts) return value
    return (
      <>
        {parts[1] && (
          <span className='text-primary me-[.15em] text-[.67em] font-medium'>
            {parts[1]}
          </span>
        )}
        {parts[2]}
        <span className='text-[.82em]'>{parts[3]}</span>
      </>
    )
  }

  return (
    <div
      ref={box}
      className='mt-2 h-10 min-w-0 overflow-hidden text-[33px] leading-10 font-semibold tracking-[-.04em] whitespace-nowrap tabular-nums'
      title={sensitiveVisible ? formatted : undefined}
    >
      {sensitiveVisible ? (
        <>
          <span ref={full}>{amountParts(formatted)}</span>
          {compact && (
            <span ref={short} hidden>
              {amountParts(compact)}
            </span>
          )}
        </>
      ) : (
        <span className='text-[26px]'>••••••</span>
      )}
    </div>
  )
}

export function CommonLogsStats() {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const { isAdminView: isAdmin } = useLogsViewScope()
  const search = route.useSearch()
  const { sensitiveVisible, setSensitiveVisible } = useUsageLogsContext()
  const params = useMemo(
    () =>
      buildApiParams({
        page: 1,
        pageSize: 1,
        searchParams: search,
        columnFilters: [],
        isAdmin,
      }),
    [isAdmin, search]
  )
  const {
    data: stats,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['usage-logs-stats', isAdmin, user?.id, params],
    queryFn: async () =>
      requireServerSuccess(
        await (isAdmin ? getLogStats : getUserLogStats)(params)
      ).data,
  })
  const range = {
    start_timestamp: params.start_timestamp || 0,
    end_timestamp: params.end_timestamp || 0,
    username: isAdmin ? search.username : undefined,
  }
  const trend = useQuery({
    queryKey: ['usage-logs-trend', isAdmin, user?.id, range],
    queryFn: async () => {
      const { data } = requireServerSuccess(
        await getUserQuotaDates(range, isAdmin)
      )
      return Array.isArray(data) ? data : []
    },
    staleTime: 60000,
  })
  const daily = range.end_timestamp - range.start_timestamp > 2 * 86400
  const summary = useMemo(
    () => usageSummary(trend.data || [], search.model, daily ? 'day' : 'hour'),
    [trend.data, search.model, daily]
  )
  const preset =
    !search.startTime && !search.endTime
      ? 'today'
      : logRangePreset(
          new Date(range.start_timestamp * 1000),
          new Date(range.end_timestamp * 1000)
        )
  let usageLabel = t('Usage for selected range')
  if (preset === 'today') usageLabel = t("Today's usage")
  else if (preset === '1h') usageLabel = t('Usage in the last hour')
  else if (preset === '24h') {
    usageLabel = t('Usage in the last {{hours}} hours', { hours: 24 })
  } else if (preset === '7d' || preset === '30d') {
    usageLabel = t('Usage in the last {{days}} days', {
      days: preset === '7d' ? 7 : 30,
    })
  }
  const percent = accountRemaining(user?.quota, user?.used_quota)
  let remainingVariant: StatusVariant = 'neutral'
  if (percent != null) {
    if (percent <= 10) remainingVariant = 'danger'
    else if (percent <= 25) remainingVariant = 'amber'
    else remainingVariant = 'success'
  }
  const remainingColor = textColorMap[remainingVariant]
  const remainingStroke = {
    danger: 'var(--status-error)',
    amber: 'var(--status-caution)',
    success: 'var(--status-good)',
    neutral: 'var(--border)',
  }[remainingVariant]
  const percentLabel = percent == null ? '—' : `${percent.toFixed(1)}%`
  const formatted = stats ? formatLogQuota(stats.quota || 0) : '—'
  const filtered = !!(
    search.token ||
    search.channel ||
    search.requestId ||
    search.group ||
    search.upstreamRequestId ||
    search.type?.some((type) => type !== '0')
  )
  const visibleStats = [
    [
      t('Requests'),
      trend.isLoading || trend.isError ? undefined : summary.requests,
    ],
    [t('RPM'), stats?.rpm],
    [t('TPM'), stats?.tpm],
  ] as const
  const numbers = new Intl.NumberFormat(toIntlLocale(i18n.language))
  const shortNumbers = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  })
  return (
    <div className='bg-card rounded-lg border p-4 @min-[610px]/usage:p-6'>
      <div className='grid min-w-0 gap-y-5 @min-[708px]/usage:grid-cols-[273px_minmax(0,1fr)] @min-[880px]/usage:grid-cols-[248px_minmax(0,1fr)_222px] @min-[938px]/usage:grid-cols-[270px_minmax(0,1fr)_242px] @min-[1200px]/usage:grid-cols-[307px_minmax(0,1fr)_275px]'>
        <div className='flex min-w-0 flex-col justify-between gap-4 @min-[708px]/usage:border-e @min-[708px]/usage:pe-5 @min-[1200px]/usage:pe-7'>
          <div className='flex items-center justify-between gap-2'>
            <div className='min-w-0 flex-1'>
              <div className='text-foreground flex items-center gap-1.5 text-[13px] font-medium'>
                <Wallet className='text-primary size-[17px] shrink-0' />
                <span className='min-w-0 leading-tight'>{usageLabel}</span>
                <Button
                  variant='ghost'
                  size='icon-xs'
                  aria-label={sensitiveVisible ? t('Hide') : t('Show')}
                  onClick={() => setSensitiveVisible(!sensitiveVisible)}
                >
                  {sensitiveVisible ? <Eye /> : <EyeOff />}
                </Button>
              </div>
              <UsageAmount
                quota={stats?.quota}
                sensitiveVisible={sensitiveVisible}
                formatted={isLoading ? '…' : formatted}
              />
            </div>
            <Dialog>
              <DialogTrigger
                render={
                  <button
                    type='button'
                    disabled={!sensitiveVisible}
                    aria-label={t('Account left')}
                    className='focus-visible:ring-ring relative grid size-24 shrink-0 place-items-center rounded-full bg-transparent p-0 focus-visible:ring-2 focus-visible:ring-offset-2 enabled:cursor-pointer'
                  />
                }
              >
                <svg
                  viewBox='0 0 96 96'
                  aria-hidden
                  className='absolute inset-0 size-full -rotate-90 fill-none'
                  strokeWidth='4'
                >
                  <circle cx='48' cy='48' r='44' stroke='var(--border)' />
                  {percent !== null && sensitiveVisible && (
                    <circle
                      cx='48'
                      cy='48'
                      r='44'
                      pathLength='100'
                      stroke={remainingStroke}
                      strokeDasharray={`${percent} 100`}
                      strokeLinecap={percent > 0 ? 'round' : 'butt'}
                    />
                  )}
                </svg>
                <span className='grid w-full justify-items-center gap-0.5 px-2 text-center'>
                  <strong
                    className={cn(
                      'block text-base leading-5 font-semibold whitespace-nowrap tabular-nums',
                      sensitiveVisible && remainingColor
                    )}
                  >
                    {sensitiveVisible ? percentLabel : '••••'}
                  </strong>
                  <span className='text-foreground text-xs leading-4'>
                    {t('Account left')}
                  </span>
                </span>
              </DialogTrigger>
              {sensitiveVisible && (
                <DialogContent className='sm:max-w-sm'>
                  <DialogHeader>
                    <DialogTitle>{t('Account left')}</DialogTitle>
                  </DialogHeader>
                  <div className='bg-muted/40 rounded-lg p-4'>
                    <div className='flex flex-wrap items-center justify-between gap-2 font-semibold tabular-nums'>
                      <span className='text-xl'>
                        {user?.quota == null ? '—' : formatLogQuota(user.quota)}
                      </span>
                      <span className={remainingColor}>{percentLabel}</span>
                    </div>
                    <div className='bg-border mt-3 h-1.5 overflow-hidden rounded-full'>
                      <div
                        className={cn(
                          'h-full rounded-full',
                          dotColorMap[remainingVariant]
                        )}
                        style={{ width: `${percent ?? 0}%` }}
                      />
                    </div>
                  </div>
                  <dl className='grid gap-3 tabular-nums'>
                    <div className='flex justify-between gap-2'>
                      <dt>{t('Cumulative usage')}</dt>
                      <dd>
                        {user?.used_quota == null
                          ? '—'
                          : formatLogQuota(user.used_quota)}
                      </dd>
                    </div>
                    <div className='flex justify-between gap-2'>
                      <dt>{t('Total account quota')}</dt>
                      <dd>
                        {user?.used_quota == null || user?.quota == null
                          ? '—'
                          : formatLogQuota(
                              Math.max(0, user.quota) +
                                Math.max(0, user.used_quota)
                            )}
                      </dd>
                    </div>
                  </dl>
                  <p className='text-muted-foreground text-xs'>
                    {t('Remaining balance / (remaining balance + used quota)')}
                  </p>
                </DialogContent>
              )}
            </Dialog>
          </div>
          <dl className='grid grid-cols-[1fr_0.91fr_1.12fr] divide-x border-t pt-4'>
            {visibleStats.map(([label, value]) => (
              <div
                key={label}
                className='min-w-0 ps-3 first:ps-0 @min-[1200px]/usage:ps-5'
              >
                <dt className='text-muted-foreground text-xs font-medium'>
                  {label}
                </dt>
                <dd
                  className='mt-1 text-[17px] leading-6 font-semibold tabular-nums'
                  title={value == null ? undefined : numbers.format(value)}
                >
                  {value == null
                    ? '—'
                    : (value >= 100000 ? shortNumbers : numbers).format(value)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className='min-w-0 @min-[708px]/usage:ps-6 @min-[880px]/usage:pe-6 @min-[1200px]/usage:pe-7'>
          {sensitiveVisible && <Trend daily={daily} points={summary.points} />}
          {!sensitiveVisible && (
            <p className='text-muted-foreground py-12 text-center'>••••</p>
          )}
        </div>
        <div className='min-w-0 @min-[708px]/usage:@max-[880px]/usage:col-span-2 @min-[880px]/usage:border-s @min-[880px]/usage:ps-6'>
          {sensitiveVisible && <ModelCosts models={summary.models} />}
        </div>
      </div>
      {filtered && (
        <p className='text-muted-foreground mt-3 text-xs'>
          {t(
            'Requests, trends and model shares follow the time range, user and model filters.'
          )}
        </p>
      )}
      {(trend.isError || isError) && (
        <p role='alert' className='text-destructive mt-2 text-xs'>
          {t('Failed to load statistics')}
        </p>
      )}
    </div>
  )
}
