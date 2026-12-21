import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import type {
  UsageMetric,
  UsagePoint,
} from '@/features/dashboard/lib/overview-usage'
import { toIntlLocale } from '@/i18n/languages'
import { formatBillingCurrencyFromQuota } from '@/lib/currency'
import { formatCredits, formatNumber } from '@/lib/format'

export type PlotSeries = { key: UsageMetric; name: string; color: string }

export function UsagePlot(props: {
  points: UsagePoint[]
  series: PlotSeries[]
  hourly?: boolean
}) {
  const id = useId().replaceAll(':', '')
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const dates = new Intl.DateTimeFormat(locale, {
    month: '2-digit',
    day: '2-digit',
  })
  const times = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const dateLabel = (stamp: number) => {
    const time = stamp * 1000
    if (!props.hourly) return dates.format(time)
    return `${dates.format(time)} ${times.format(time)}`
  }
  const multiple = props.series.length > 1
  const axisHeight = props.hourly ? 58 : 28
  const height = 162 + axisHeight
  return (
    <div
      className='min-w-0 text-[11px]'
      style={{ height }}
      role='group'
      aria-label={t('Usage trend')}
    >
      <ResponsiveContainer width='100%' height='100%' minWidth={0}>
        <AreaChart
          data={props.points}
          margin={{
            top: 10,
            right: props.hourly ? 40 : 22,
            bottom: 0,
            left: props.hourly ? 22 : 0,
          }}
        >
          <defs>
            {props.series.map((s) => (
              <linearGradient
                key={s.key}
                id={id + s.key}
                x1='0'
                x2='0'
                y1='0'
                y2='1'
              >
                <stop
                  stopColor={s.color}
                  stopOpacity={multiple ? 0.14 : 0.19}
                />
                <stop offset='1' stopColor={s.color} stopOpacity={0.015} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid
            vertical={false}
            stroke='var(--border)'
            strokeDasharray='3 4'
          />
          <XAxis
            dataKey='timestamp'
            tickFormatter={dateLabel}
            tickLine={false}
            axisLine={false}
            interval='preserveStartEnd'
            angle={props.hourly ? -30 : 0}
            tickMargin={props.hourly ? 20 : 2}
            minTickGap={props.hourly ? 40 : 24}
            height={axisHeight}
            tick={{ fill: 'var(--muted-foreground)' }}
          />
          <YAxis
            width='auto'
            tickLine={false}
            axisLine={false}
            tickFormatter={formatCredits}
            allowDecimals={false}
            tick={{ fill: 'var(--muted-foreground)' }}
          />
          {multiple && (
            <YAxis
              orientation='right'
              yAxisId='requests'
              width='auto'
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--muted-foreground)' }}
              tickFormatter={formatCredits}
            />
          )}
          <Tooltip
            isAnimationActive={false}
            cursor={{
              stroke: 'var(--muted-foreground)',
              strokeDasharray: '3 4',
            }}
            content={({ active, payload }) => {
              const point: UsagePoint | undefined = payload?.[0]?.payload
              if (!active || !point) return null
              return (
                <div className='bg-popover text-popover-foreground space-y-1.5 rounded-md border px-3 py-2 text-xs shadow-md'>
                  <div className='font-medium'>
                    {dateLabel(point.timestamp)}
                  </div>
                  {props.series.map((s) => (
                    <div key={s.key} className='flex items-center gap-2'>
                      <span
                        className='size-2 rounded-full'
                        style={{ background: s.color }}
                      />
                      <span className='text-muted-foreground'>{s.name}</span>
                      <span className='ms-auto ps-2 font-semibold tabular-nums'>
                        {formatNumber(point[s.key], locale)}
                      </span>
                    </div>
                  ))}
                  {props.series.some((s) => s.key === 'credits') && (
                    <div className='text-end'>
                      ≈ {formatBillingCurrencyFromQuota(point.credits)}
                    </div>
                  )}
                </div>
              )
            }}
          />
          {props.series.map((s) => (
            <Area
              key={s.key}
              dataKey={s.key}
              type='monotone'
              yAxisId={multiple && s.key === 'requests' ? 'requests' : 0}
              stroke={s.color}
              strokeWidth={multiple ? 1.7 : 2.2}
              fill={`url(#${id}${s.key})`}
              dot={props.points.length === 1}
              activeDot={{
                r: 4,
                fill: s.color,
                stroke: 'var(--card)',
                strokeWidth: 1.5,
              }}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
