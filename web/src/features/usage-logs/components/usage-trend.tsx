/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useId, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatLogQuota, quotaUnitsToDollars } from '@/lib/format'
import { formatUsageTick, usageChartScale } from '@/lib/usage-chart-scale'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import type { usageSummary } from '../lib/usage-summary'

type Metric = 'quota' | 'count' | 'tokens'

export function UsageTrend({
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
  // Keep the scale and the tooltip in the same site-configured currency.
  useSystemConfigStore((state) => state.config.currency)
  const factor = metric === 'quota' ? quotaUnitsToDollars(1) : 1
  const peak = points.reduce((n, p) => Math.max(n, p[metric]), 0)
  const { meta } = getCurrencyDisplay()
  const symbol = metric === 'quota' && meta.kind !== 'tokens' ? meta.symbol : ''
  const scale = usageChartScale(
    peak * factor,
    metric !== 'quota' || meta.kind === 'tokens'
  )
  const start = points[0]?.at || 0
  const duration = (points.at(-1)?.at || 0) - start
  const x = (at: number) =>
    duration ? 4 + ((at - start) / duration) * 592 : 300
  const y = (v: number) => 118 - ((v * factor) / scale.max) * 100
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
  const inspect = (event: PointerEvent<SVGSVGElement>) => {
    if (!points.length) return
    const rect = event.currentTarget.getBoundingClientRect()
    const cursor = ((event.clientX - rect.left) / rect.width) * 600
    setHover(
      points.reduce(
        (best, point, index) =>
          Math.abs(x(point.at) - cursor) < Math.abs(x(points[best].at) - cursor)
            ? index
            : best,
        0
      )
    )
  }

  return (
    <div className='flex min-h-36 min-w-0 flex-col'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='flex items-center gap-2 text-sm font-semibold'>
          <span aria-hidden className='bg-primary size-2 shrink-0 rounded-full' />
          {labels[metric]}
          {metric === 'quota' && meta.kind === 'tokens' && (
            <span className='text-muted-foreground text-[11px] font-normal'>
              {options.tokens}
            </span>
          )}
        </h2>
        <div className='flex gap-3 text-xs'>
          {(Object.keys(options) as Metric[]).map((k) => (
            <button
              type='button'
              key={k}
              aria-pressed={metric === k}
              onClick={() => {
                setHover(undefined)
                setMetric(k)
              }}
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
      <div
        className='grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-[11px] tabular-nums'
        dir='ltr'
      >
        <div
          className='text-muted-foreground relative h-32 text-right leading-none'
          aria-hidden
        >
          {[...scale.ticks].reverse().map((tick, index) => (
            <div
              key={tick}
              className='relative'
              style={{ top: `${((18 + index * 25) * 100) / 124}%`, height: 0 }}
            >
              <span
                className='block max-w-24 -translate-y-1/2 truncate'
                title={symbol || undefined}
              >
                {formatUsageTick(tick)}
                {symbol}
              </span>
            </div>
          ))}
        </div>
        <div className='relative min-w-0'>
          {!points.length && (
            <span className='text-muted-foreground bg-card absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-2 text-xs'>
              {t('No data')}
            </span>
          )}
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
            className='text-primary block h-32 w-full overflow-visible'
            viewBox='0 0 600 124'
            preserveAspectRatio='none'
            tabIndex={points.length ? 0 : undefined}
            onFocus={(e) => {
              if (e.currentTarget.matches(':focus-visible')) {
                setHover(points.length - 1)
              }
            }}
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
            onPointerMove={inspect}
            onPointerDown={inspect}
            onPointerCancel={() => setHover(undefined)}
          >
            <defs>
              <linearGradient id={gradient} x1='0' y1='0' x2='0' y2='1'>
                <stop stopColor='currentColor' stopOpacity='.22' />
                <stop offset='1' stopColor='currentColor' stopOpacity='.015' />
              </linearGradient>
            </defs>
            {scale.ticks.map((tick, index) => (
              <line
                key={tick}
                x1='0'
                x2='600'
                y1={118 - index * 25}
                y2={118 - index * 25}
                stroke='var(--border)'
                strokeDasharray='4 4'
              />
            ))}
            {points.length === 1 && (
              <line
                x1='290'
                x2='310'
                y1={y(points[0][metric])}
                y2={y(points[0][metric])}
                stroke='currentColor'
                strokeWidth='2'
                strokeLinecap='round'
                vectorEffect='non-scaling-stroke'
              />
            )}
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
          {selected && (
            <div
              aria-hidden
              className='pointer-events-none absolute inset-x-0 top-0 h-32'
            >
              <span
                className='bg-primary absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full'
                style={{
                  left: `${x(selected.at) / 6}%`,
                  top: `${(100 * y(selected[metric])) / 124}%`,
                }}
              />
            </div>
          )}
          <div className='text-muted-foreground flex justify-between gap-1 [&>span:only-child]:mx-auto'>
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
      </div>
    </div>
  )
}
