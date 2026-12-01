import { useTranslation } from 'react-i18next'

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import type { RequestSuccessPoint } from '@/features/performance-metrics/types'
import {
  navigateHistoryBar,
  statusFromAvailability,
} from '@/features/status-board/history-bar'

import '@/features/status-board/history-bars.css'
import { toIntlLocale } from '@/i18n/languages'

export function RequestHistory({
  points,
  end,
}: {
  points?: RequestSuccessPoint[] | null
  end?: number
}) {
  const { t, i18n } = useTranslation()
  const windowEnd = end ?? Date.now() / 1000
  const lastHour = Math.floor(windowEnd / 3600) * 3600
  const hours = Array.from({ length: 24 }, (_, i) => lastHour - (23 - i) * 3600)
  const byHour = new Map(
    (points ?? [])
      .filter(
        (point) =>
          Number.isFinite(point.success_rate) &&
          point.success_rate >= 0 &&
          point.success_rate <= 100 &&
          (point.request_count == null || point.request_count > 0)
      )
      .map((point) => [point.ts, point])
  )
  const latest = hours
    .map((ts) => byHour.get(ts))
    .reverse()
    .find(Boolean)
  const time = (ts: number) =>
    new Date(ts * 1000).toLocaleString(toIntlLocale(i18n.language), {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  return (
    <div
      className='mt-auto pt-5'
      role='region'
      aria-label={t('Hourly request success rate')}
    >
      <div className='text-muted-foreground mb-2 flex justify-between gap-2 text-xs'>
        <span>{t('Hourly request success rate')}</span>
        <span className='text-right tabular-nums'>
          {latest
            ? `${time(latest.ts)} · ${latest.success_rate.toFixed(2)}%`
            : t('No hourly request data')}
        </span>
      </div>
      <div className='request-history-series status-history-bars'>
        {hours.map((ts, index) => {
          const point = byHour.get(ts)
          const status = statusFromAvailability(
            point?.success_rate ?? Number.NaN
          )
          const label = `${time(ts)} – ${time(Math.min(ts + 3600, windowEnd))} · ${point ? `${point.success_rate.toFixed(2)}%${point.request_count == null ? '' : ` · ${point.request_count} ${t('Requests')}`}` : t('No data available')}`
          return (
            <Tooltip key={ts}>
              <TooltipTrigger
                aria-label={label}
                tabIndex={index === hours.length - 1 ? 0 : -1}
                onKeyDown={navigateHistoryBar}
                className={`history-bar ${status}`}
              >
                <span className='history-bar-fill' aria-hidden='true' />
              </TooltipTrigger>
              <TooltipContent className='max-w-72'>{label}</TooltipContent>
            </Tooltip>
          )
        })}
      </div>
      <div className='text-muted-foreground mt-2 flex justify-between text-[10px]'>
        <span>{time(hours[0])}</span>
        <span>{time(windowEnd)}</span>
      </div>
    </div>
  )
}
