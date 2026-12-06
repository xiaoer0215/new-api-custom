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
    <span className='inline-flex items-center gap-2 font-mono text-[12.5px] text-[#626d7b]'>
      {showBars && (
        <svg
          width='87'
          height='14'
          viewBox='0 0 87 14'
          shapeRendering='crispEdges'
          className='block shrink-0'
          aria-hidden
        >
          {bars.map((bar, i) => {
            const color =
              bar.successRate == null
                ? 'fill-slate-300 dark:fill-slate-600'
                : bar.successRate >= 95
                  ? 'fill-emerald-500'
                  : bar.successRate >= 80
                    ? 'fill-amber-500'
                    : 'fill-red-500'
            return (
              <rect
                key={bar.ts}
                x={i * 4}
                y={0}
                width={3}
                height={14}
                className={color}
              >
                <title>
                  {bar.successRate == null
                    ? t('No requests')
                    : bar.successRate.toFixed(2) + '%'}
                </title>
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
