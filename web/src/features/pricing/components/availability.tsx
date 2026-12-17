import { useTranslation } from 'react-i18next'

import type { PerfModelSummary } from '@/features/performance-metrics/types'

import {
  buildAvailabilityBars,
  catalogBarCount,
} from '../lib/availability-bars'

export function Availability({
  metric,
  showBars,
}: {
  metric?: PerfModelSummary
  showBars: boolean
}) {
  const { t } = useTranslation()
  const emptyLabel = t('No requests')
  const carriedLabel = t('Last recorded rate')
  const bars = buildAvailabilityBars(
    metric?.recent_success_series ?? [],
    Date.now(),
    catalogBarCount
  )
  const rate =
    metric && metric.request_count !== 0 && Number.isFinite(metric.success_rate)
      ? metric.success_rate
      : metric?.recent_success_series?.at(-1)?.success_rate
  return (
    <span className='text-muted-foreground inline-flex max-w-full min-w-0 items-center gap-2 text-xs whitespace-nowrap tabular-nums'>
      {showBars && (
        <svg
          width='87'
          height='14'
          viewBox='0 0 87 14'
          shapeRendering='crispEdges'
          className='block min-w-0 shrink'
          preserveAspectRatio='none'
          aria-hidden
        >
          {bars.map((bar, i) => {
            let color = 'fill-border'
            let label = emptyLabel
            if (bar.successRate != null) {
              const percent = `${bar.successRate.toFixed(2)}%`
              label = bar.hasRequest ? percent : `${carriedLabel} · ${percent}`
              if (bar.successRate >= 95) color = 'fill-(--status-good)'
              else if (bar.successRate >= 80) color = 'fill-(--status-caution)'
              else color = 'fill-(--status-error)'
            }
            return (
              <rect
                key={bar.ts}
                x={i * 4}
                y={0}
                width={3}
                height={14}
                className={color}
              >
                <title>{label}</title>
              </rect>
            )
          })}
        </svg>
      )}
      {rate !== undefined && Number.isFinite(rate)
        ? `${rate.toFixed(2)}%`
        : t('No data')}
    </span>
  )
}
