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
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowDownUp, CalendarDays, RefreshCw } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  useOverviewHistory,
  useOverviewTokenBreakdown,
  useOverviewUsage,
} from '@/features/dashboard/hooks/use-overview-data'
import { useOverviewLogLink } from '@/features/dashboard/lib/overview-log-link'
import {
  activityDays,
  aggregateUsage,
  localDay,
  rankUsage,
  type UsageMetric,
} from '@/features/dashboard/lib/overview-usage'
import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
import { formatCredits, formatNumber } from '@/lib/format'
import type { AuthUser } from '@/stores/auth-store'

import { ModelRanking } from './model-ranking'
import { UsageActivity } from './usage-activity'
import { UsageMetrics } from './usage-metrics'
import { UsagePlot } from './usage-plot'

import './usage-overview.css'

type Options = {
  metric?: UsageMetric | 'all'
  range?: 7 | 30
  unit?: 'day' | 'hour'
}

export function SummaryCards({ user }: { user: AuthUser | null }) {
  const { t, i18n } = useTranslation()
  const { status, loading, isPlaceholderData } = useStatus()
  const locale = toIntlLocale(i18n.language)
  const openLog = useOverviewLogLink()
  const navigate = useNavigate()
  const search = useSearch({ strict: false })
  const update = (part: Options) =>
    void navigate({
      to: '/dashboard/$section',
      params: { section: 'overview' },
      search: {
        range: search.range,
        unit: search.unit,
        metric: search.metric,
        ...part,
      },
      replace: true,
      resetScroll: false,
    })
  const maxDays = Math.max(1, status?.log_max_range_days || 365)
  const ranges = ([7, 30] as const).filter((n) => n <= maxDays)
  const defaultDays = maxDays >= 30 ? 30 : Math.min(7, maxDays)
  const period =
    search.range && search.range <= maxDays ? search.range : defaultDays
  const hourly = search.unit === 'hour'
  const metric = search.metric ?? 'all'
  const key = metric === 'all' ? 'tokens' : metric
  const split = key === 'input' || key === 'output'
  const client = useQueryClient()
  const usage = useOverviewUsage(
    loading || isPlaceholderData ? undefined : user?.id,
    period
  )
  const { start = 0, end = 0 } = usage.data ?? {}
  const history = useOverviewHistory(user?.id, end, maxDays, period)
  const breakdown = useOverviewTokenBreakdown(user?.id, start, split)
  const active = split ? breakdown : usage
  const ready = !!usage.data
  const failed = usage.isError || active.isError
  const busy = usage.isFetching || history.query.isFetching || active.isFetching
  const refresh = () => {
    void client.invalidateQueries({
      queryKey: ['dashboard', 'overview', 'account', user?.id],
    })
    void usage.refetch()
    if (end && maxDays > period) void history.query.refetch()
    if (start && split) void breakdown.refetch()
  }
  const splitRows = split ? breakdown.data : undefined
  const daily = useMemo(
    () => aggregateUsage(start, end, usage.data?.rows ?? [], splitRows),
    [start, end, usage.data, splitRows]
  )
  const live = useMemo(
    () =>
      hourly
        ? aggregateUsage(start, end, usage.data?.rows ?? [], splitRows, true)
        : daily,
    [hourly, daily, start, end, usage.data, splitRows]
  )
  const ranking = useMemo(() => rankUsage(live, key), [live, key])
  const past = history.query.data
  const historyStart = history.start
  const calendar = useMemo(() => {
    if (!past || maxDays <= period) return daily.points
    return activityDays(historyStart, end, past, daily.points)
  }, [historyStart, end, past, daily, maxDays, period])
  // Only the selected period has separate input and output counts.
  const activityLoading = split ? breakdown.isLoading : history.query.isLoading
  const activityReady = split ? !failed && !!splitRows : !activityLoading
  const selectDay = useCallback(
    (day: number) => {
      openLog(
        day,
        Math.min(localDay(day, 1) - 1, Math.floor(Date.now() / 1000))
      )
    },
    [openLog]
  )
  const labels = {
    tokens: t('Total tokens'),
    input: t('Input tokens'),
    output: t('Output tokens'),
    requests: t('Requests'),
    credits: t('Credits'),
  }
  const dates = new Intl.DateTimeFormat(locale, {
    month: '2-digit',
    day: '2-digit',
  })
  const options = {
    ...labels,
    input: t('Input'),
    output: t('Output'),
    all: t('All'),
  }
  const lines: UsageMetric[] =
    metric === 'all' ? ['tokens', 'requests', 'credits'] : [metric]
  const series = lines.map((line) => ({
    key: line,
    name: labels[line],
    color: `var(--usage-${line})`,
  }))
  const totalRequests = Number(user?.request_count) || 0
  const summary = [
    [
      t('Daily average'),
      ready ? formatCredits(daily.total.credits / period) : '—',
    ],
    [t('Last 24h usage'), ready ? formatCredits(daily.recent) : '—'],
    [t('Total consumed'), formatCredits(Number(user?.used_quota) || 0)],
    [
      t('Total requests'),
      totalRequests >= 100_000
        ? formatCredits(totalRequests)
        : formatNumber(totalRequests, locale),
      formatNumber(totalRequests, locale),
    ],
  ]
  return (
    <div className='usage-overview overview-colors flex min-w-0 flex-col gap-3.5 tabular-nums'>
      <header className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-lg font-semibold tracking-tight'>
          {t('Usage at a glance')}
        </h2>
        <div className='flex flex-wrap items-center gap-2'>
          {ready && (
            <span className='text-muted-foreground hidden items-center gap-1.5 px-1 text-xs md:inline-flex'>
              <CalendarDays className='size-3.5' />
              {dates.formatRange(start * 1000, end * 1000)}
            </span>
          )}
          {ranges.length > 0 ? (
            <div
              className='overview-seg'
              role='group'
              aria-label={t('Time range')}
            >
              {ranges.map((n) => (
                <button
                  key={n}
                  type='button'
                  aria-pressed={period === n}
                  onClick={() => update({ range: n })}
                >
                  {t('Last {{count}} days', { count: n })}
                </button>
              ))}
            </div>
          ) : (
            <span className='text-xs'>
              {t('Last {{count}} days', { count: period })}
            </span>
          )}
          <button
            className='bg-card hover:bg-muted grid size-8 cursor-pointer place-items-center rounded-md border disabled:opacity-50'
            type='button'
            disabled={busy}
            title={t('Refresh')}
            aria-label={t('Refresh')}
            onClick={refresh}
          >
            <RefreshCw className='size-3.5' />
          </button>
        </div>
      </header>
      <UsageMetrics
        days={daily.points}
        history={calendar}
        ready={ready}
        user={user}
        total={daily.total}
        recent={daily.recent}
        metric={metric}
        select={(metric) => update({ metric })}
      />
      <section className='bg-card min-w-0 rounded-md border'>
        <div className='overview-charts grid min-w-0'>
          <div className='overview-trend min-w-0 p-3.5 sm:px-5 sm:py-4'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <h3 className='text-[15px] font-semibold'>{t('Usage trend')}</h3>
              <div
                role='group'
                aria-label={t('Trend metric')}
                className='overview-seg overview-metrics'
              >
                {(Object.keys(options) as (keyof typeof options)[]).map((k) => (
                  <button
                    key={k}
                    type='button'
                    aria-pressed={metric === k}
                    onClick={() => update({ metric: k })}
                  >
                    <span
                      aria-hidden='true'
                      className='overview-metric-dot'
                      style={{ background: `var(--usage-${k})` }}
                    />
                    {options[k]}
                  </button>
                ))}
              </div>
            </div>
            <div className='text-muted-foreground my-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs'>
              {series.map((s) => (
                <span key={s.key} className='inline-flex items-center gap-1.5'>
                  <i
                    className='size-1.5 rounded-full'
                    style={{ background: s.color }}
                  />
                  {s.name}
                </span>
              ))}
              {metric === 'all' && (
                <span className='overview-axis-hint'>
                  {t('Left: Credits / Tokens · Right: requests')}
                </span>
              )}
              {metric !== 'all' && ready && active.data && (
                <strong className='text-foreground font-semibold'>
                  {formatNumber(live.total[key], locale)}
                </strong>
              )}
              {split && (
                <span className='text-[11px]'>
                  {t('Based on retained usage logs')}
                </span>
              )}
              <button
                type='button'
                title={t('Time Granularity')}
                className='hover:text-foreground ms-auto inline-flex cursor-pointer items-center gap-1'
                onClick={() => update({ unit: hourly ? 'day' : 'hour' })}
              >
                {hourly ? t('By hour') : t('By day')}
                <ArrowDownUp className='size-3.5' />
              </button>
            </div>
            {failed && (
              <div className='grid h-48 place-items-center'>
                <button
                  type='button'
                  className='cursor-pointer text-sm text-blue-600 dark:text-blue-400'
                  onClick={refresh}
                >
                  {t('Failed to load usage. Retry')}
                </button>
              </div>
            )}
            {!failed && (!ready || !active.data) && (
              <div className='text-muted-foreground grid h-48 place-items-center text-xs'>
                {t('Loading')}
              </div>
            )}
            {!failed && ready && active.data && (
              <UsagePlot points={live.points} series={series} hourly={hourly} />
            )}
          </div>
          <ModelRanking
            rows={failed ? [] : ranking}
            label={labels[key]}
            color={`var(--usage-${key})`}
            failed={failed}
            loading={!failed && (!ready || !active.data)}
            onSelect={(model) => openLog(start, end, model)}
          />
        </div>
        <dl className='overview-totals bg-muted/20 grid grid-cols-2 gap-y-3 border-t py-3 sm:grid-cols-4'>
          {summary.map(([label, value, fullValue], i) => (
            <div
              key={label}
              className='flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 px-3 even:border-s sm:not-first:border-s xl:px-5'
            >
              <dt className='text-muted-foreground text-xs'>{label}</dt>
              <dd
                title={fullValue}
                className='text-sm font-semibold [overflow-wrap:anywhere]'
              >
                {value}{' '}
                {i < 3 && (
                  <span className='text-muted-foreground text-[11px] font-normal'>
                    {t('Credits')}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {ready && !split && history.query.isError && !history.query.data && (
        <p role='status' className='text-muted-foreground text-xs'>
          {t('Usage history is unavailable. Showing the selected period.')}{' '}
          <button
            type='button'
            onClick={() => void history.query.refetch()}
            className='cursor-pointer text-blue-600 dark:text-blue-400'
          >
            {t('Retry')}
          </button>
        </p>
      )}
      {ready && activityReady && (
        <UsageActivity
          days={split ? daily.points : calendar}
          logRangeDays={maxDays}
          metric={key}
          onSelect={selectDay}
        />
      )}
      {ready && activityLoading && (
        <div className='text-muted-foreground bg-card grid h-48 place-items-center rounded-md border text-xs'>
          {t('Loading')}
        </div>
      )}
    </div>
  )
}
