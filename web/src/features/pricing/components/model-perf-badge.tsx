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
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { getSuccessRateDotClass } from '@/features/performance-metrics/lib/format'
import type { SuccessRatePoint } from '@/features/performance-metrics/types'
import { formatCompactCount } from '@/lib/compact-count'
import { cn } from '@/lib/utils'

export type ModelPerfBadgeData = {
  avg_latency_ms: number
  success_rate: number
  avg_tps: number
  recent_success_series?: SuccessRatePoint[]
}

export interface ModelPerfBadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  perf: ModelPerfBadgeData | undefined
}

function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '--'
  return value > 1 ? String(Math.round(value)) : value.toFixed(1)
}

function formatCompactLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '--'
  if (ms >= 1_000) return `${formatCompactNumber(ms / 1_000)}s`
  return `${formatCompactNumber(ms)}ms`
}

function formatCompactThroughput(tps: number): string {
  if (!Number.isFinite(tps) || tps <= 0) return '--'
  const digits = tps <= 1 || tps === 1_000 ? 1 : 0
  const count = formatCompactCount(tps, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  return `${count}t`
}

export const ModelPerfBadge = memo(function ModelPerfBadge(
  props: ModelPerfBadgeProps
) {
  const { t } = useTranslation()

  if (!props.perf) return null

  const recentRates = (props.perf.recent_success_series ?? [])
    .filter(
      (point) =>
        Number.isFinite(point.ts) &&
        Number.isFinite(point.success_rate) &&
        point.success_rate >= 0 &&
        point.success_rate <= 100
    )
    .sort((a, b) => a.ts - b.ts)
    .map((point) => point.success_rate)
  const statusRates = recentRates.slice(-3)
  const statusBars = [
    ...Array(Math.max(0, 3 - statusRates.length)).fill(null),
    ...statusRates,
  ].slice(-3) as Array<number | null>

  return (
    <div
      aria-label={t('Performance metrics for the last 24 hours')}
      className={cn(
        'hidden w-[132px] grid-cols-[38px_48px_30px] gap-x-2 text-right tabular-nums min-[460px]:grid',
        props.className
      )}
    >
      <div title={t('Average latency')} className='min-w-0'>
        <div className='text-muted-foreground/55 text-[10px] leading-4'>
          {t('Latency short')}
        </div>
        <div className='text-muted-foreground/80 font-mono text-xs leading-4 whitespace-nowrap'>
          {formatCompactLatency(props.perf.avg_latency_ms)}
        </div>
      </div>
      <div title={t('Throughput')} className='min-w-0'>
        <div className='text-muted-foreground/55 truncate text-[10px] leading-4'>
          {t('Throughput short')}
        </div>
        <div className='text-muted-foreground/80 font-mono text-xs leading-4 whitespace-nowrap'>
          {formatCompactThroughput(props.perf.avg_tps)}
        </div>
      </div>
      <div
        title={`${t('Success rate')}: ${props.perf.success_rate.toFixed(1)}%`}
        className='min-w-0'
      >
        <div className='text-muted-foreground/55 truncate text-[10px] leading-4'>
          {t('Status short')}
        </div>
        <div
          role='img'
          aria-label={t(
            'Recent success-rate samples; gray bars indicate missing data.'
          )}
          className='flex h-4 items-center justify-end gap-0.5'
        >
          {(['oldest', 'middle', 'latest'] as const).map((slot, index) => (
            <span
              key={slot}
              aria-hidden
              className={cn(
                'w-1 rounded-[2px]',
                index === 0 && 'h-2',
                index === 1 && 'h-2.5',
                index === 2 && 'h-3',
                statusBars[index] == null &&
                  index === 0 &&
                  'bg-muted-foreground/10',
                statusBars[index] == null &&
                  index !== 0 &&
                  'bg-muted-foreground/15',
                statusBars[index] != null &&
                  getSuccessRateDotClass(statusBars[index])
              )}
            />
          ))}
        </div>
      </div>
    </div>
  )
})
