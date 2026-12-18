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
import { Activity, Cpu, Gauge, ListOrdered, Wallet } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef } from 'react'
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
import { commonLogRefresh } from '../lib/refresh'
import {
  accountRemaining,
  logRangePreset,
  usageSummary,
} from '../lib/usage-summary'
import { buildApiParams } from '../lib/utils'
import { useLogsViewScope } from './usage-logs-provider'
import { UsageTrend } from './usage-trend'

const route = getRouteApi('/_authenticated/usage-logs/$section')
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
  formatted,
}: {
  quota?: number
  formatted: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const full = useRef<HTMLSpanElement>(null)
  const short = useRef<HTMLSpanElement>(null)
  const candidate =
    quota != null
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
  }, [compact, formatted])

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
      title={formatted}
    >
      <span ref={full}>{amountParts(formatted)}</span>
      {compact && (
        <span ref={short} hidden>
          {amountParts(compact)}
        </span>
      )}
    </div>
  )
}

export function CommonLogsStats() {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const { isAdminView: isAdmin } = useLogsViewScope()
  const search = route.useSearch()
  // Recompute the implicit local date on refresh, including after midnight.
  const params = buildApiParams({
    page: 1,
    pageSize: 1,
    searchParams: search,
    columnFilters: [],
    isAdmin,
  })
  const {
    data: stats,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['usage-logs-stats', isAdmin, user?.id, params],
    ...commonLogRefresh(search),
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
    ...commonLogRefresh(search),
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
    {
      label: t('Requests'),
      value: trend.isLoading || trend.isError ? undefined : summary.requests,
      Icon: Activity,
      iconClassName: 'text-blue-700 dark:text-blue-300',
      labelClassName: 'text-blue-700 dark:text-blue-300',
    },
    {
      label: t('RPM'),
      value: stats?.rpm,
      Icon: Gauge,
      iconClassName: 'text-cyan-800 dark:text-cyan-300',
      labelClassName: 'text-cyan-800 dark:text-cyan-300',
    },
    {
      label: t('TPM'),
      value: stats?.tpm,
      Icon: Cpu,
      iconClassName: 'text-violet-700 dark:text-violet-300',
      labelClassName: 'text-violet-700 dark:text-violet-300',
    },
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
              </div>
              <UsageAmount
                quota={stats?.quota}
                formatted={isLoading ? '…' : formatted}
              />
            </div>
            <Dialog>
              <DialogTrigger
                render={
                  <button
                    type='button'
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
                  {percent !== null && (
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
                      remainingColor
                    )}
                  >
                    {percentLabel}
                  </strong>
                  <span className='text-foreground text-xs leading-4'>
                    {t('Account left')}
                  </span>
                </span>
              </DialogTrigger>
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
            </Dialog>
          </div>
          <dl className='grid min-w-0 grid-cols-3 gap-1.5 border-t pt-3'>
            {visibleStats.map(
              ({ label, value, Icon, iconClassName, labelClassName }) => (
                <div
                  key={label}
                  className='border-border/70 bg-muted/20 flex min-w-0 items-center justify-center gap-1 rounded-md border px-1.5 py-2 @min-[1200px]/usage:px-2'
                >
                  <dt
                    className={cn(
                      'flex min-w-0 items-center gap-1 truncate whitespace-nowrap text-[10px] leading-4 font-medium @min-[1200px]/usage:text-[11px]',
                      labelClassName
                    )}
                  >
                    <Icon
                      aria-hidden='true'
                      className={cn('size-3 shrink-0', iconClassName)}
                    />
                    <span className='min-w-0 truncate whitespace-nowrap'>
                      {label}
                    </span>
                  </dt>
                  <dd
                    className='shrink-0 text-xs leading-4 font-semibold tabular-nums @min-[1200px]/usage:text-sm'
                    title={value == null ? undefined : numbers.format(value)}
                  >
                    {value == null
                      ? '—'
                      : (value >= 100000 ? shortNumbers : numbers).format(
                          value
                        )}
                  </dd>
                </div>
              )
            )}
          </dl>
        </div>
        <div className='min-w-0 @min-[708px]/usage:ps-6 @min-[880px]/usage:pe-6 @min-[1200px]/usage:pe-7'>
          <UsageTrend daily={daily} points={summary.points} />
        </div>
        <div className='min-w-0 @min-[708px]/usage:@max-[880px]/usage:col-span-2 @min-[880px]/usage:border-s @min-[880px]/usage:ps-6'>
          <ModelCosts models={summary.models} />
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
