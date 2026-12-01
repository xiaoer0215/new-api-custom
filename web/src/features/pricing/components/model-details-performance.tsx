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
import { AlertTriangle, HeartPulse, Timer } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { getPerfMetrics } from '@/features/performance-metrics/api'
import {
  formatLatency,
  formatThroughput,
  formatUptimePct,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import type {
  PerformanceGroup,
  PerformanceSeriesPoint,
} from '@/features/performance-metrics/types'
import { toIntlLocale } from '@/i18n/languages'
import type { GroupDisplayName } from '@/lib/group-display'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { useAvailabilityHistory } from '../hooks/use-sketch-metrics'
import { buildAvailabilityBars } from '../lib/availability-bars'
import type { UptimeDayPoint } from '../lib/mock-stats'
import type { PricingModel } from '../types'
import { LatencyTrendChart, UptimeTrendChart } from './model-details-charts'

function StatCard(props: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: React.ReactNode
  hint?: string
  valueClassName?: string
}) {
  const Icon = props.icon
  return (
    <div className='bg-background flex flex-col gap-1 rounded-lg border p-3'>
      <span className='text-muted-foreground inline-flex items-center gap-1.5 text-[10px] font-medium tracking-wider uppercase'>
        <Icon className='size-3' />
        {props.label}
      </span>
      <span
        className={cn(
          'text-foreground font-mono text-lg font-semibold tabular-nums',
          props.valueClassName
        )}
      >
        {props.value}
      </span>
      {props.hint && (
        <span className='text-muted-foreground/70 text-[11px]'>
          {props.hint}
        </span>
      )}
    </div>
  )
}

function toUptimePct(value: number): number {
  if (!Number.isFinite(value)) return 0
  const clamped = Math.min(100, Math.max(0, value))
  return Math.round(clamped * 100) / 100
}

function toLatencySeries(series: PerformanceSeriesPoint[]) {
  return series
    .filter((point) => point.avg_ttft_ms > 0)
    .map((point) => ({
      timestamp: new Date(point.ts * 1000).toISOString(),
      group: 'latency',
      ttft_ms: point.avg_ttft_ms,
    }))
}

function toUptimeSeries(series: PerformanceSeriesPoint[]): UptimeDayPoint[] {
  return series.map((point) => ({
    date: new Date(point.ts * 1000).toISOString(),
    uptime_pct: toUptimePct(point.success_rate),
    incidents: point.success_rate < 100 ? 1 : 0,
    outage_minutes: 0,
  }))
}

export function ModelDetailsPerformance(props: {
  showAvailabilityBars?: boolean
  model: PricingModel
  groupDisplayNames?: Record<string, GroupDisplayName>
  group?: string
  variant?: 'full' | 'compact'
  weeklyGroup?: PerformanceGroup
  weeklyLoading?: boolean
}) {
  const { t, i18n } = useTranslation()
  const weekly = props.variant === 'compact'
  const metricsQuery = useQuery({
    queryKey: ['perf-metrics', props.model.model_name, props.group],
    queryFn: async () =>
      requireServerSuccess(
        await getPerfMetrics(props.model.model_name, 24, props.group)
      ),
    staleTime: 60 * 1000,
    enabled: !weekly,
    refetchInterval: 60_000,
  })
  const historyQuery = useAvailabilityHistory(props.group, !weekly)
  const summary = weekly ? props.weeklyGroup : metricsQuery.data?.data.summary
  const series = useMemo(
    () => metricsQuery.data?.data.series ?? [],
    [metricsQuery.data]
  )
  const latencySeries = useMemo(() => toLatencySeries(series), [series])
  const uptimeSeries = useMemo(() => toUptimeSeries(series), [series])
  const historySeries =
    historyQuery.data?.data.models.find(
      (entry) => entry.model_name === props.model.model_name
    )?.recent_success_series ?? []
  const hourlyBars = buildAvailabilityBars(
    weekly ? (props.weeklyGroup?.series ?? []) : historySeries,
    Date.now(),
    weekly ? 7 * 24 : 24
  )
  // Six-hour snapshots retain the original hourly carry-forward and expiry.
  const bars = weekly
    ? hourlyBars.filter((_, index) => index % 6 === 5)
    : hourlyBars
  if (weekly ? props.weeklyLoading : metricsQuery.isLoading) {
    return (
      <div className='text-muted-foreground rounded-lg border p-6 text-center text-sm'>
        {t('Performance data is not yet available for this model.')}
      </div>
    )
  }

  const avgTps = summary?.avg_tps ?? 0
  const avgLatency = summary?.avg_latency_ms ?? 0
  const successRate = summary?.success_rate ?? Number.NaN
  const incidentCount = uptimeSeries.reduce((s, p) => s + p.incidents, 0)

  return (
    <div className='flex flex-col gap-4'>
      {props.variant !== 'compact' && (
        <div className='grid grid-cols-1 gap-2 sm:grid-cols-3'>
          <StatCard
            icon={Timer}
            label='TPS'
            value={formatThroughput(avgTps)}
            hint={t('Sustained tokens per second')}
          />
          <StatCard
            icon={Timer}
            label={t('Average latency')}
            value={formatLatency(avgLatency)}
          />
          <StatCard
            icon={HeartPulse}
            label={t('Success rate')}
            value={formatUptimePct(successRate)}
            hint={
              incidentCount > 0
                ? t('{{count}} incidents in the last 24 hours', {
                    count: incidentCount,
                  })
                : t('No incidents in the last 24 hours')
            }
            valueClassName={getSuccessRateTextClass(successRate)}
          />
        </div>
      )}

      <section>
        {!weekly && (
          <SectionHeader icon={HeartPulse} title={t('Per-group performance')} />
        )}
        <div className='overflow-hidden rounded-lg border'>
          <div className='grid sm:grid-cols-3 sm:divide-x [&>div]:rounded-none [&>div]:border-0 [&>div]:p-4'>
            <StatCard
              icon={HeartPulse}
              label={weekly ? t('Success rate') : t('24-hour availability')}
              value={formatUptimePct(successRate)}
              valueClassName={getSuccessRateTextClass(successRate)}
            />
            <StatCard
              icon={Timer}
              label={t('Average latency')}
              value={formatLatency(avgLatency)}
            />
            <StatCard
              icon={Timer}
              label={t('Throughput short')}
              value={formatThroughput(avgTps)}
            />
          </div>
          {props.showAvailabilityBars !== false && (
            <div className='border-t p-4'>
              {weekly && (
                <div className='text-muted-foreground mb-2 text-xs'>
                  {t('Last 7 days')}
                </div>
              )}
              <div
                className={
                  weekly
                    ? 'grid grid-cols-[repeat(28,minmax(0,1fr))] gap-0.5 sm:gap-1 [&>i]:h-6'
                    : 'flex h-7 items-stretch gap-1'
                }
                role='img'
                aria-label={
                  weekly ? t('Last 7 days') : t('Availability (last 24h)')
                }
              >
                {bars.map((bar) => {
                  let levelClass = 'bg-slate-200 dark:bg-slate-700'
                  if (bar.successRate != null && bar.successRate >= 95) {
                    levelClass = 'bg-emerald-500'
                  } else if (bar.successRate != null && bar.successRate >= 80) {
                    levelClass = 'bg-amber-500'
                  } else if (bar.successRate != null) {
                    levelClass = 'bg-red-500'
                  }
                  return (
                    <i
                      key={bar.ts}
                      title={`${new Date(bar.ts).toLocaleString(toIntlLocale(i18n.language), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${bar.successRate != null ? formatUptimePct(bar.successRate) : t('No data')}`}
                      className={`min-w-0 flex-1 rounded-[2px] ${levelClass}`}
                    />
                  )
                })}
              </div>
              <div className='text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px]'>
                <span className='inline-flex items-center gap-1.5'>
                  <i className='size-2 rounded-sm bg-emerald-500' />
                  {t('Success rate')} ≥ 95%
                </span>
                <span className='inline-flex items-center gap-1.5'>
                  <i className='size-2 rounded-sm bg-amber-500' />
                  {t('Success rate')} 80–&lt;95%
                </span>
                <span className='inline-flex items-center gap-1.5'>
                  <i className='size-2 rounded-sm bg-red-500' />
                  {t('Success rate')} &lt; 80%
                </span>
                <span className='inline-flex items-center gap-1.5'>
                  <i className='size-2 rounded-sm bg-slate-300 dark:bg-slate-600' />
                  {t('No data')}
                </span>
              </div>
            </div>
          )}
        </div>
      </section>

      {props.variant !== 'compact' && (
        <section>
          <SectionHeader
            icon={Timer}
            title={t('Latency trend (last 24h)')}
            description={t('Average TTFT')}
          />
          <LatencyTrendChart series={latencySeries} />
        </section>
      )}

      {props.variant !== 'compact' && (
        <section>
          <SectionHeader
            icon={HeartPulse}
            title={t('Availability (last 24h)')}
            description={t(
              'Success rate excludes business rejections and includes the current partial hour.'
            )}
            accent={
              incidentCount > 0 ? (
                <span className='inline-flex items-center gap-1 text-amber-600 dark:text-amber-400'>
                  <AlertTriangle className='size-3.5' />
                  {t('{{count}} incidents', {
                    count: incidentCount,
                  })}
                </span>
              ) : null
            }
          />
          <UptimeTrendChart series={uptimeSeries} />
        </section>
      )}
    </div>
  )
}

function SectionHeader(props: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description?: string
  accent?: React.ReactNode
}) {
  const Icon = props.icon
  return (
    <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
      <div className='flex min-w-0 items-center gap-2'>
        <Icon className='text-muted-foreground/70 size-3.5 shrink-0' />
        <div className='min-w-0'>
          <div className='text-foreground text-sm font-semibold'>
            {props.title}
          </div>
          {props.description && (
            <p className='text-muted-foreground/80 text-xs'>
              {props.description}
            </p>
          )}
        </div>
      </div>
      {props.accent && (
        <div className='shrink-0 text-xs font-medium'>{props.accent}</div>
      )}
    </div>
  )
}
