import { useLocation, useNavigate } from '@tanstack/react-router'
import {
  Activity,
  Clock3,
  Grid2X2,
  Info,
  Network,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react'
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { SiteLogo } from '@/components/layout/components/site-logo'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { useTheme } from '@/context/theme-provider'

import './status-board.css'
import './history-bars.css'
import { useSystemConfig } from '@/hooks/use-system-config'
import { localizedNavigationHref } from '@/i18n/language-routing'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { getGroupDisplayName, type GroupDisplayName } from '@/lib/group-display'

import {
  navigateHistoryBar,
  statusFromAvailability,
  type StatusKind,
} from './history-bar'

type Bucket = {
  status?: string
  success_count?: number
  error_count?: number
  total_count?: number
  success_rate?: number
  avg_use_time?: number
  index?: number
}

type GroupStat = {
  group?: string
  group_ratio?: number
  display_name?: string
  status?: string
  success_count?: number
  total_count?: number
  success_rate?: number
  avg_use_time?: number
  error_count?: number
  error_message?: string
  last_error?: string
  reason?: string
  buckets?: Bucket[]
}

type Theme = {
  categoryName?: string
  groups?: string[]
}

type TooltipState = {
  key: string
  date: string
  status: StatusKind
  statusLabel: string
  latency: string
  message: string
  left: number
  top: number
  anchor: DOMRect
}

type StatusWindow = '3h' | '12h' | '24h'

type ApiPayload = {
  success?: boolean
  data?: GroupStat[]
  themes?: Theme[]
  message?: string
  group_display_names?: Record<string, GroupDisplayName>
  show_overall_success_rate?: boolean
}

const STATUS_BOARD_BUILD = '20261112-sketch-integration'

function statusKind(value: unknown): StatusKind {
  if (value === 'red' || value === 'outage' || value === 'error') {
    return 'outage'
  }
  if (value === 'orange' || value === 'degraded' || value === 'warning') {
    return 'degraded'
  }
  if (value === 'green' || value === 'operational' || value === 'success') {
    return 'operational'
  }
  return 'unknown'
}

function formatPercent(value: unknown) {
  const number = Number(value)
  return Number.isFinite(number) ? `${number.toFixed(2)}%` : '-'
}

function formatLatency(value: unknown) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0
    ? `${(number * 1000).toFixed(0)}ms`
    : '-'
}

function formatLatencyLabel(value: unknown, t: (key: string) => string) {
  const formatted = formatLatency(value)
  return formatted === '-' ? t('No latency data available') : formatted
}

function getOverallSuccessRate(stats: GroupStat[]) {
  const rates: number[] = []
  for (const stat of stats) {
    const buckets = stat.buckets || []
    if (buckets.length === 0) {
      const statSuccess = Number(stat.success_count)
      const statError = Number(stat.error_count)
      const success = Number.isFinite(statSuccess)
        ? Math.max(0, statSuccess)
        : 0
      const error = Number.isFinite(statError) ? Math.max(0, statError) : 0
      const total = success + error
      if (total > 0) rates.push((Math.min(success, total) / total) * 100)
      continue
    }
    rates.push(
      ...buckets
        .map((bucket) => getBucketAvailability(bucket, buckets))
        .filter(Number.isFinite)
    )
  }
  return rates.length > 0
    ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length
    : Number.NaN
}

function getBucketAvailability(bucket: Bucket, _allBuckets?: Bucket[]) {
  const successCount = Number(bucket.success_count)
  const errorCount = Number(bucket.error_count)
  const reportedTotal = Number(bucket.total_count)
  const success = Number.isFinite(successCount) ? Math.max(0, successCount) : 0
  const error = Number.isFinite(errorCount) ? Math.max(0, errorCount) : 0
  const total =
    Number.isFinite(reportedTotal) && reportedTotal > 0
      ? reportedTotal
      : success + error

  // Unknown buckets are before the first real request and stay empty. The
  // backend marks later empty buckets green, which represents one synthetic
  // successful request.
  if (total <= 0) {
    return bucket.status === 'unknown' ? Number.NaN : 100
  }
  if (Number.isFinite(successCount)) {
    return Math.max(0, Math.min(100, (success / total) * 100))
  }
  const reportedRate = Number(bucket.success_rate)
  return Number.isFinite(reportedRate)
    ? Math.max(0, Math.min(100, reportedRate))
    : Number.NaN
}

function getGroupAvailability(stat: GroupStat) {
  const buckets = stat.buckets || []
  if (buckets.length === 0) {
    const totalCount = Number(stat.total_count)
    const successRate = Number(stat.success_rate)
    return totalCount > 0 && Number.isFinite(successRate)
      ? successRate
      : Number.NaN
  }

  const rates = buckets
    .map((bucket) => getBucketAvailability(bucket, buckets))
    .filter(Number.isFinite)
  return rates.length > 0
    ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length
    : Number.NaN
}

function formatRangeEndingAt(end: Date, hours: number) {
  const start = new Date(end.getTime() - hours * 60 * 60 * 1000)
  const format = (date: Date) =>
    `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  return `${format(start)} - ${format(end)}`
}

function formatDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function getHistoryCutoffDate() {
  const cutoff = new Date()
  cutoff.setHours(0, 0, 0, 0)
  cutoff.setDate(cutoff.getDate() - 29)
  return cutoff
}

function formatIncidentDate(date: Date, locale?: string) {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function getWindowHours(windowKey: StatusWindow) {
  switch (windowKey) {
    case '3h':
      return 3
    case '12h':
      return 12
    default:
      return 24
  }
}

function getInitialMobileState() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 767px)').matches
  )
}

function getBarCount(windowKey: StatusWindow, isMobile: boolean) {
  void windowKey
  return isMobile ? 30 : 60
}

function getOverallBarCount(isMobile: boolean) {
  return isMobile ? 45 : 90
}

function formatBucketDate(
  date: Date,
  locale?: string,
  includeDate = true,
  includeSeconds = true
) {
  const language = String(locale || '').toLowerCase()
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
    hour12: false,
  }).format(date)
  if (!includeDate) return time

  const dateText = language.startsWith('zh')
    ? `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}`
    : `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}/${date.getFullYear()}`
  return `${dateText} ${time}`
}

function bucketRange(
  index: number,
  total: number,
  hours: number,
  locale?: string,
  rangeEnd = Date.now()
) {
  const now = new Date(rangeEnd)
  const totalMilliseconds = hours * 60 * 60 * 1000
  const step = totalMilliseconds / Math.max(total, 1)
  const start = new Date(now.getTime() - totalMilliseconds + step * index)
  const end = new Date(Math.min(now.getTime(), start.getTime() + step))
  const isLongRange = hours >= 24 * 30
  if (!isLongRange) {
    return `${formatBucketDate(start, locale, false)} - ${formatBucketDate(end, locale, false)}`
  }
  return `${formatBucketDate(start, locale)} - ${formatBucketDate(end, locale)}`
}

function statusText(status: StatusKind, t: (key: string) => string) {
  if (status === 'outage') return t('Outage')
  if (status === 'degraded') return t('Degraded')
  if (status === 'operational') return t('Operational')
  return t('Unknown')
}

function statusMessage(status: StatusKind, t: (key: string) => string) {
  if (status === 'outage') return t('Some components are experiencing issues')
  if (status === 'degraded') return t('Degraded performance recently')
  if (status === 'operational') return t('No known service interruptions')
  return t('No monitoring data yet')
}

function normalizeGroupDisplayNames(
  value: Record<string, GroupDisplayName> | undefined
) {
  const result: Record<string, GroupDisplayName> = {}
  for (const [key, displayName] of Object.entries(value || {})) {
    const normalizedKey = key.trim()
    if (normalizedKey) result[normalizedKey] = displayName
  }
  return result
}

function isStatusWindow(value: string | null): value is StatusWindow {
  return value === '3h' || value === '12h' || value === '24h'
}

function errorReason(stat: GroupStat) {
  return stat.error_message || stat.last_error || stat.reason || ''
}

function overallStatusText(
  status: StatusKind,
  loading: boolean,
  t: (key: string) => string
) {
  if (loading) return t('Checking system status')
  if (status === 'unknown') return t('No monitoring data yet')
  if (status === 'outage') return t('Some components are experiencing issues')
  if (status === 'degraded') return t('Some systems are degraded')
  return t('All systems operational')
}

function StatusIcon({ status }: { status: StatusKind }) {
  if (status === 'operational') {
    return (
      <svg
        width='16'
        height='16'
        viewBox='2 2 16 16'
        xmlns='http://www.w3.org/2000/svg'
        className='status-icon operational'
        fill='currentColor'
        aria-hidden='true'
      >
        <path
          d='M10 2C5.589 2 2 5.589 2 10C2 14.411 5.589 18 10 18C14.411 18 18 14.411 18 10C18 5.589 14.411 2 10 2ZM13.843 7.708L9.593 13.208C9.457 13.384 9.25 13.491 9.028 13.499C9.018 13.499 9.009 13.499 9 13.499C8.788 13.499 8.585 13.409 8.442 13.251L6.192 10.751C5.915 10.443 5.94 9.969 6.248 9.691C6.557 9.415 7.029 9.439 7.308 9.747L8.956 11.579L12.657 6.79C12.91 6.462 13.382 6.402 13.709 6.655C14.037 6.908 14.097 7.379 13.844 7.707L13.843 7.708Z'
          fill='currentColor'
        />
      </svg>
    )
  }

  return (
    <svg
      width='16'
      height='16'
      viewBox='0 0 16 16'
      xmlns='http://www.w3.org/2000/svg'
      className={`status-icon ${status}`}
      fill='currentColor'
      aria-hidden='true'
    >
      <path
        d='M15.189 10.557L9.764 1.161C9.344 0.434 8.592 0 7.752 0C6.912 0 6.16 0.434 5.74 1.161L0.315 10.557C-0.105 11.284 -0.105 12.152 0.315 12.879C0.735 13.607 1.487 14.041 2.327 14.041H13.177C14.017 14.041 14.769 13.607 15.189 12.879C15.609 12.152 15.609 11.284 15.189 10.557ZM7.002 4.541C7.002 4.127 7.338 3.791 7.752 3.791C8.166 3.791 8.502 4.127 8.502 4.541V8.041C8.502 8.455 8.166 8.791 7.752 8.791C7.338 8.791 7.002 8.455 7.002 8.041V4.541ZM7.752 11.61C7.2 11.61 6.752 11.161 6.752 10.61C6.752 10.059 7.2 9.61 7.752 9.61C8.304 9.61 8.752 10.059 8.752 10.61C8.752 11.161 8.304 11.61 7.752 11.61Z'
        fill='currentColor'
      />
    </svg>
  )
}

function groupStatusFromBuckets(stat: GroupStat): StatusKind {
  const availability = getGroupAvailability(stat)
  if (!Number.isFinite(availability)) return 'unknown'
  if (availability <= 60) return 'outage'
  if (availability < 90) return 'degraded'
  return 'operational'
}

function overallStatusFromRate(stats: GroupStat[]): StatusKind {
  if (stats.length === 0) return 'unknown'
  const rate = getOverallSuccessRate(stats)
  if (!Number.isFinite(rate)) return 'unknown'
  if (rate <= 60) return 'outage'
  if (rate < 90) return 'degraded'
  return 'operational'
}

const HistoryBars = memo(function HistoryBars({
  buckets,
  hours,
  onShowTooltip,
  onHideTooltip,
  seriesKey,
  t,
  locale,
  barCount,
  orientation = 'horizontal',
  rangeEnd,
}: {
  buckets?: Bucket[]
  hours: number
  onShowTooltip: (tooltip: TooltipState) => void
  onHideTooltip: () => void
  seriesKey: string
  t: (key: string) => string
  locale?: string
  barCount: number
  orientation?: 'horizontal' | 'vertical'
  rangeEnd: number
}) {
  const hoveredBarRef = useRef<string | null>(null)
  const source = useMemo<Bucket[]>(() => {
    if (!buckets?.length) {
      return Array.from({ length: barCount }, (_, index) => ({
        index,
        status: 'unknown',
      }))
    }
    if (buckets.length === barCount) return buckets

    // Keep the configured visual bar count. A source interval can occupy
    // multiple display bars when the backend uses a coarser bucket size.
    return Array.from({ length: barCount }, (_, index) => {
      const sourceIndex = Math.min(
        buckets.length - 1,
        Math.floor((index * buckets.length) / barCount)
      )
      return {
        ...buckets[sourceIndex],
        index,
      }
    })
  }, [barCount, buckets])
  return (
    <div
      className={`history-bars status-history-bars ${orientation === 'vertical' ? 'vertical' : ''}`}
      aria-label={t('System Status')}
      onMouseMove={(event) => {
        const target = (event.target as HTMLElement).closest<HTMLButtonElement>(
          '[data-bar-index]'
        )
        if (!target || !event.currentTarget.contains(target)) return
        const index = Number(target.dataset.barIndex)
        const bucket = source[index]
        if (!bucket) return
        const barKey = `${seriesKey}:${bucket.index ?? index}`
        if (hoveredBarRef.current === barKey) return
        hoveredBarRef.current = barKey
        const rect = target.getBoundingClientRect()
        const status = statusFromAvailability(
          getBucketAvailability(bucket, source)
        )
        onShowTooltip({
          key: barKey,
          date: bucketRange(index, source.length, hours, locale, rangeEnd),
          status,
          statusLabel: statusText(status, t),
          latency: formatLatencyLabel(bucket.avg_use_time, t),
          message: statusMessage(status, t),
          left: rect.left,
          top: rect.top,
          anchor: rect,
        })
      }}
      onMouseLeave={() => {
        hoveredBarRef.current = null
        onHideTooltip()
      }}
    >
      {source.map((bucket, index) => {
        const barKey = `${seriesKey}:${bucket.index ?? index}`
        const status = statusFromAvailability(
          getBucketAvailability(bucket, source)
        )
        const date = bucketRange(index, source.length, hours, locale, rangeEnd)
        return (
          <button
            key={barKey}
            type='button'
            data-bar-index={index}
            tabIndex={index === source.length - 1 ? 0 : -1}
            className={`history-bar ${status}`}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                onHideTooltip()
                return
              }
              navigateHistoryBar(event)
            }}
            style={
              orientation === 'vertical'
                ? {
                    height: `${Math.max(
                      4,
                      Number.isFinite(getBucketAvailability(bucket, source))
                        ? getBucketAvailability(bucket, source)
                        : 0
                    )}%`,
                  }
                : undefined
            }
            aria-label={`${date} ${statusText(status, t)}`}
            onFocus={(event) => {
              hoveredBarRef.current = barKey
              const rect = event.currentTarget.getBoundingClientRect()
              onShowTooltip({
                key: barKey,
                date,
                status,
                statusLabel: statusText(status, t),
                latency: formatLatencyLabel(bucket.avg_use_time, t),
                message: statusMessage(status, t),
                left: rect.left,
                top: rect.top,
                anchor: rect,
              })
            }}
            onBlur={(event) => {
              if (
                !event.currentTarget.parentElement?.contains(
                  event.relatedTarget as Node
                )
              ) {
                hoveredBarRef.current = null
                onHideTooltip()
              }
            }}
          >
            <span className='history-bar-fill' aria-hidden='true' />
          </button>
        )
      })}
    </div>
  )
})

function buildOverallBuckets(stats: GroupStat[]) {
  const bucketCount = Math.max(
    ...stats.map((stat) => stat.buckets?.length || 0),
    0
  )
  return Array.from({ length: bucketCount }, (_, index) => {
    let rateSum = 0
    let rateCount = 0
    let useTimeSum = 0
    let latencyCount = 0
    for (const stat of stats) {
      const bucket = stat.buckets?.[index]
      if (!bucket) {
        continue
      }

      const rate = getBucketAvailability(bucket, stat.buckets)
      if (Number.isFinite(rate)) {
        rateSum += rate
        rateCount += 1
      }
      const latency = Number(bucket.avg_use_time)
      if (Number.isFinite(latency) && latency > 0) {
        useTimeSum += latency
        latencyCount += 1
      }
    }
    const rate = rateCount > 0 ? rateSum / rateCount : Number.NaN
    let status: Bucket['status'] = 'unknown'
    if (rate <= 60) {
      status = 'red'
    } else if (rate < 90) {
      status = 'orange'
    } else if (Number.isFinite(rate)) {
      status = 'green'
    }
    return {
      index,
      success_count: Number.isFinite(rate) ? rate : 0,
      error_count: Number.isFinite(rate) ? Math.max(0, 100 - rate) : 0,
      total_count: Number.isFinite(rate) ? 100 : 0,
      success_rate: rate,
      avg_use_time: latencyCount > 0 ? useTimeSum / latencyCount : 0,
      status,
    }
  })
}

function OverallRateCard({
  stats,
  hours,
  barCount,
  t,
  locale,
  onShowTooltip,
  onHideTooltip,
  rangeEnd,
}: {
  stats: GroupStat[]
  hours: number
  barCount: number
  t: (key: string) => string
  locale?: string
  onShowTooltip: (tooltip: TooltipState) => void
  onHideTooltip: () => void
  rangeEnd: number
}) {
  const buckets = useMemo(() => buildOverallBuckets(stats), [stats])
  return (
    <section
      className='overall-rate-card'
      aria-label={t('Overall success rate')}
    >
      <div className='overall-rate-heading'>
        <div>
          <div className='overall-rate-title'>
            <span>{t('Overall success rate')}</span>
          </div>
        </div>
      </div>
      <HistoryBars
        buckets={buckets}
        hours={hours}
        barCount={barCount}
        onShowTooltip={onShowTooltip}
        onHideTooltip={onHideTooltip}
        seriesKey='overall'
        t={t}
        locale={locale}
        orientation='vertical'
        rangeEnd={rangeEnd}
      />
    </section>
  )
}

function AvailabilityTrend({
  stats,
  hours,
  t,
  rangeEnd,
}: {
  stats: GroupStat[]
  hours: number
  t: (key: string) => string
  rangeEnd: number
}) {
  const points = useMemo(() => {
    const buckets = buildOverallBuckets(stats)
    if (buckets.length === 0) return ''
    const width = 640
    const height = 96
    return buckets
      .map((bucket, index) => {
        const value = getBucketAvailability(bucket)
        if (!Number.isFinite(value)) return null
        const x = (index / Math.max(buckets.length - 1, 1)) * width
        const y = height - (value / 100) * (height - 12) - 6
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .filter((point): point is string => point !== null)
      .join(' ')
  }, [stats])

  return (
    <section className='trend-card' aria-labelledby='trendTitle'>
      <div className='card-heading'>
        <h2 id='trendTitle'>{t('Availability trend')}</h2>
        <span className='trend-caption'>
          {t('Aggregated from recent checks')}
        </span>
        <span className='trend-range'>
          {formatRangeEndingAt(new Date(rangeEnd), hours)}
        </span>
      </div>
      {points ? (
        <svg
          className='trend-chart'
          viewBox='0 0 640 96'
          role='img'
          aria-label={t('Availability trend')}
        >
          <polyline
            points={points}
            fill='none'
            stroke='currentColor'
            strokeWidth='3'
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        </svg>
      ) : (
        <div className='empty-state'>{t('No monitoring data yet')}</div>
      )}
    </section>
  )
}

function GroupRow({
  stat,
  hours,
  t,
  locale,
  barCount,
  onShowTooltip,
  onHideTooltip,
  displayNames,
  language,
  rangeEnd,
  onDetails,
}: {
  stat: GroupStat
  hours: number
  t: (key: string) => string
  locale?: string
  barCount: number
  onShowTooltip: (tooltip: TooltipState) => void
  onHideTooltip: () => void
  displayNames?: Record<string, GroupDisplayName>
  language: string
  rangeEnd: number
  onDetails: (stat: GroupStat) => void
}) {
  const rowStatus = groupStatusFromBuckets(stat)
  const groupKey = stat.group || ''
  const displayName =
    getGroupDisplayName(groupKey, displayNames?.[groupKey], language) ||
    stat.display_name
  const availability = getGroupAvailability(stat)
  return (
    <div className='group-row'>
      <div className='group-toggle'>
        <StatusIcon status={rowStatus} />
        <h3>{displayName || t('Unknown')}</h3>
        {Number.isFinite(Number(stat.group_ratio)) ? (
          <button
            type='button'
            className='group-ratio'
            aria-label={`${displayName} · ${t('Group ratio')}`}
            onClick={() => onDetails(stat)}
          >
            ×
            {Number(stat.group_ratio)
              .toFixed(2)
              .replace(/0+$/, '')
              .replace(/\.$/, '')}
          </button>
        ) : null}
      </div>
      <div className='group-chart-heading'>
        {Number(stat.avg_use_time) > 0 && (
          <span title={t('Average latency')}>
            {formatLatency(stat.avg_use_time)}
          </span>
        )}
        <strong>{formatPercent(availability)}</strong>
      </div>
      <HistoryBars
        buckets={stat.buckets}
        hours={hours}
        barCount={barCount}
        onShowTooltip={onShowTooltip}
        onHideTooltip={onHideTooltip}
        seriesKey={`group:${stat.group || 'unknown'}`}
        t={t}
        locale={locale}
        rangeEnd={rangeEnd}
      />
    </div>
  )
}

export function StatusBoardPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const pathname = useLocation({ select: (location) => location.pathname })
  const { systemName, logo, hasCustomLogo } = useSystemConfig()
  const [wordmark, setWordmark] = useState<string>()
  const [stats, setStats] = useState<GroupStat[]>([])
  const [themes, setThemes] = useState<Theme[]>([])
  const history =
    pathname === '/status-board/history' ||
    pathname === '/status-board/history/'
  const [incidentDate, setIncidentDate] = useState(() => new Date())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [groupDetails, setGroupDetails] = useState<{
    title: string
    rows: GroupStat[]
  } | null>(null)
  const [updatedAt, setUpdatedAt] = useState(() => Date.now())
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const [isMobile, setIsMobile] = useState(getInitialMobileState)
  const [windowKey, setWindowKey] = useState<StatusWindow>(() =>
    typeof window !== 'undefined' &&
    isStatusWindow(window.localStorage.getItem('status-board-window'))
      ? (window.localStorage.getItem('status-board-window') as StatusWindow)
      : '24h'
  )
  const [eventFilter, setEventFilter] = useState('all')
  const [serviceFilter, setServiceFilter] = useState<
    'all' | 'attention' | 'unknown'
  >('all')
  const { resolvedTheme, setTheme } = useTheme()
  const darkMode = resolvedTheme === 'dark'
  const [groupDisplayNames, setGroupDisplayNames] = useState<
    Record<string, GroupDisplayName>
  >({})
  const [showOverallSuccessRate, setShowOverallSuccessRate] = useState(true)
  const viewingToday = formatDateKey(incidentDate) === formatDateKey(new Date())
  const fixedDay = history || !viewingToday
  const selectedDay = fixedDay ? formatDateKey(incidentDate) : undefined
  const requestSequence = useRef(0)
  const windowHours = fixedDay ? 24 : getWindowHours(windowKey)
  const rangeEnd = fixedDay
    ? new Date(
        incidentDate.getFullYear(),
        incidentDate.getMonth(),
        incidentDate.getDate() + 1
      ).getTime()
    : updatedAt
  const barCount = getBarCount(fixedDay ? '24h' : windowKey, isMobile)
  const statusTitle = `${systemName?.trim() || 'New API'} ${t('Status')}`

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)')
    const handleChange = (event: MediaQueryListEvent) => {
      const mobile = event.matches
      setIsMobile(mobile)
    }
    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [])

  const load = useCallback(async () => {
    const request = ++requestSequence.current
    setLoading(true)
    try {
      const response = await api.get<ApiPayload>('/api/status-board/status', {
        params: {
          window: selectedDay ? '24h' : windowKey,
          ...(selectedDay ? { date: selectedDay } : {}),
        },
        skipErrorHandler: true,
      })
      if (request !== requestSequence.current) return
      if (!response.data.success) {
        throw new Error(
          response.data.message || t('Failed to load group monitor data')
        )
      }
      const nextStats = Array.isArray(response.data.data)
        ? response.data.data
        : []
      setStats(nextStats)
      setThemes(response.data.themes || [])
      setShowOverallSuccessRate(
        response.data.show_overall_success_rate !== false
      )
      setGroupDisplayNames(
        normalizeGroupDisplayNames(response.data.group_display_names)
      )
      setError('')
      setUpdatedAt(Date.now())
    } catch (cause) {
      if (request !== requestSequence.current) return
      setError(
        cause instanceof Error
          ? cause.message
          : t('Failed to load group monitor data')
      )
    } finally {
      if (request === requestSequence.current) setLoading(false)
    }
  }, [selectedDay, t, windowKey])

  useEffect(() => {
    let timer: number | undefined
    let cancelled = false
    let pending = false
    let nextRefresh = 0
    const refresh = async () => {
      window.clearTimeout(timer)
      if (cancelled || pending || document.hidden) return
      if (!nextRefresh || (!fixedDay && Date.now() >= nextRefresh)) {
        pending = true
        await load()
        pending = false
        nextRefresh = Date.now() + 180_000
      }
      if (!cancelled && !document.hidden && !fixedDay) {
        timer = window.setTimeout(
          refresh,
          Math.max(0, nextRefresh - Date.now())
        )
      }
    }
    timer = window.setTimeout(refresh, 0)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [fixedDay, load])

  useEffect(() => {
    setIncidentDate(new Date())
  }, [history])

  useEffect(() => {
    window.localStorage.setItem('status-board-window', windowKey)
  }, [windowKey])

  const byGroup = useMemo(
    () => new Map(stats.map((item) => [String(item.group), item])),
    [stats]
  )
  const themeBlocks = useMemo(() => {
    const result: Array<{ title: string; rows: GroupStat[]; key: string }> = []
    for (const theme of themes) {
      const rows = (theme.groups || []).map((group) => {
        return (
          byGroup.get(group) || {
            group,
            status: 'unknown',
            error_count: 0,
            buckets: [],
          }
        )
      })
      result.push({
        title: String(theme.categoryName || '').trim(),
        rows,
        key: String(
          theme.categoryName ||
            rows.map((row) => row.group).join('|') ||
            'theme'
        ),
      })
    }
    return result
  }, [byGroup, themes])

  const overall = useMemo(() => overallStatusFromRate(stats), [stats])
  const incidents = useMemo(
    () =>
      stats.filter((item) =>
        ['degraded', 'outage'].includes(statusKind(item.status))
      ),
    [stats]
  )
  const filteredIncidents = useMemo(
    () =>
      eventFilter === 'all'
        ? incidents
        : incidents.filter((item) => String(item.group) === eventFilter),
    [eventFilter, incidents]
  )
  const displayGroupName = useCallback(
    (group: string | undefined) =>
      getGroupDisplayName(
        group || '',
        group ? groupDisplayNames[group] : undefined,
        i18n.language
      ) || t('Unknown'),
    [groupDisplayNames, i18n.language, t]
  )
  const locale = useMemo(
    () => toIntlLocale(i18n.resolvedLanguage || i18n.language),
    [i18n.language, i18n.resolvedLanguage]
  )
  const serviceStates = useMemo(
    () =>
      new Map(
        themeBlocks.flatMap((block) =>
          block.rows.map((stat) => [stat.group, groupStatusFromBuckets(stat)])
        )
      ),
    [themeBlocks]
  )
  const attentionCount = [...serviceStates.values()].filter(
    (state) => state === 'degraded' || state === 'outage'
  ).length
  const unknownCount = [...serviceStates.values()].filter(
    (state) => state === 'unknown'
  ).length
  const visibleBlocks = themeBlocks
    .map((block) => ({
      ...block,
      visibleRows: block.rows.filter((stat) => {
        const state = serviceStates.get(stat.group)
        if (serviceFilter === 'attention') {
          return state === 'degraded' || state === 'outage'
        }
        return serviceFilter === 'all' || state === 'unknown'
      }),
    }))
    .filter((block) => block.visibleRows.length > 0)
  const healthyCount = stats.filter(
    (stat) => groupStatusFromBuckets(stat) === 'operational'
  ).length
  const measuredStats = stats.filter((stat) => Number(stat.avg_use_time) > 0)
  const averageLatency = formatLatency(
    measuredStats.reduce((sum, stat) => sum + Number(stat.avg_use_time), 0) /
      measuredStats.length
  )
  const monthLabel = useMemo(
    () => formatIncidentDate(incidentDate, locale),
    [incidentDate, locale]
  )

  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current) return
    const rect = tooltipRef.current.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    let left = tooltip.anchor.left + tooltip.anchor.width / 2 - rect.width / 2
    let top = tooltip.anchor.bottom + 8
    if (top + rect.height > viewportHeight - 10) {
      top = Math.max(10, tooltip.anchor.top - rect.height - 8)
    }
    if (left < 10) left = 10
    if (left + rect.width > viewportWidth - 10) {
      left = Math.max(10, viewportWidth - rect.width - 10)
    }

    tooltipRef.current.style.transform = `translate3d(${left}px, ${top}px, 0)`
  }, [tooltip])

  const showTooltip = useCallback((state: TooltipState) => {
    setTooltip(state)
  }, [])

  const hideTooltip = useCallback(() => {
    setTooltip(null)
  }, [])

  return (
    <div
      className='status-board-shell'
      data-theme={darkMode ? 'dark' : 'light'}
    >
      <main
        className={`status-board-page page-shell ${history ? 'history-page' : ''}`}
        data-status-board-build={STATUS_BOARD_BUILD}
      >
        <div className='site-header'>
          <a
            className='brand'
            href={localizedNavigationHref('/')}
            aria-label={statusTitle}
          >
            <SiteLogo
              src={logo}
              alt=''
              custom={hasCustomLogo}
              onShapeChange={(wide) => setWordmark(wide ? logo : undefined)}
              className={
                hasCustomLogo
                  ? 'h-8 w-auto max-w-32 shrink-0'
                  : 'size-7 shrink-0'
              }
            />
            <span className='truncate'>
              {wordmark === logo ? t('Status') : statusTitle}
            </span>
          </a>
          <div className='header-actions'>
            <button
              className='theme-button'
              type='button'
              onClick={() => setTheme(darkMode ? 'light' : 'dark')}
              aria-label={darkMode ? t('Use light theme') : t('Use dark theme')}
            >
              {darkMode ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <button
              className='header-button'
              type='button'
              onClick={load}
              disabled={loading}
            >
              <RefreshCw className={loading ? 'spin' : ''} size={15} />
              {t('Refresh')}
            </button>
          </div>
        </div>

        <section className='status-hero overflow-hidden rounded-lg border'>
          <div className='status-summary flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4 sm:px-5'>
            <div className='flex flex-wrap items-center gap-3'>
              <h1 className='text-lg font-semibold tracking-tight sm:text-xl'>
                {t('System Status')}
              </h1>
              <p
                className={`status-pill inline-flex items-center gap-1.5 ${loading ? 'unknown' : overall}`}
                aria-live='polite'
              >
                <span
                  className={`status-dot ${loading ? 'unknown' : overall}`}
                  aria-hidden
                />
                {overallStatusText(overall, loading, t)}
              </p>
            </div>
            <p className='status-updated flex items-center gap-1.5 text-xs tabular-nums'>
              <Clock3 size={13} aria-hidden='true' />
              {t('Last updated')}{' '}
              {new Intl.DateTimeFormat(
                toIntlLocale(i18n.resolvedLanguage || i18n.language),
                {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: false,
                }
              ).format(updatedAt)}
            </p>
          </div>
          <div className='status-metrics grid grid-cols-2 sm:grid-cols-3'>
            <div className='status-health-metric col-span-2 grid grid-cols-[minmax(0,1fr)_auto] items-center p-4 sm:col-span-1 sm:block sm:p-5'>
              <h2 className='flex items-center gap-2'>
                <Network className='size-4' aria-hidden='true' />
                {t('Healthy groups')}
              </h2>
              <strong className='col-start-2 row-span-2 row-start-1 sm:col-auto sm:row-auto'>
                {healthyCount}
                <small> / {stats.length}</small>
              </strong>
              <div
                className='mt-3 flex max-w-32 gap-1 sm:max-w-none'
                aria-hidden='true'
              >
                {stats.map((stat) => (
                  <span
                    key={stat.group}
                    className={`status-mini-bar ${groupStatusFromBuckets(stat)}`}
                  />
                ))}
              </div>
            </div>
            <div className='p-4 sm:p-5'>
              <h2 className='flex items-center gap-2'>
                <Activity className='size-4' aria-hidden='true' />
                {t('Overall success rate')}
              </h2>
              <strong>{formatPercent(getOverallSuccessRate(stats))}</strong>
              <small>{t('Aggregated from recent checks')}</small>
            </div>
            <div className='p-4 sm:p-5'>
              <h2 className='flex items-center gap-2'>
                <Clock3 className='size-4' aria-hidden='true' />
                {t('Average latency')}
              </h2>
              <strong>{averageLatency}</strong>
              <small>{t('All services')}</small>
            </div>
          </div>
        </section>
        {error ? (
          <p
            role='alert'
            className='status-notice mt-6 rounded-xl border p-4 text-sm'
          >
            {error}
          </p>
        ) : null}
        {!error && incidents.length > 0 ? (
          <section
            className={`status-notice mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-[13px] sm:px-5 ${statusKind(incidents[0].status)}`}
          >
            <span className='flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]'>
              <StatusIcon status={statusKind(incidents[0].status)} />
              {displayGroupName(incidents[0].group)} ·{' '}
              {statusText(statusKind(incidents[0].status), t)}
            </span>
            <a
              href={localizedNavigationHref('/status-board/history')}
              className='text-primary font-medium hover:underline'
              onClick={(event) => {
                event.preventDefault()
                void navigate({ to: '/status-board/history' })
              }}
            >
              {t('View incidents')} →
            </a>
          </section>
        ) : null}
        <section className='status-card mt-5 rounded-lg border'>
          <div className='status-card-toolbar flex flex-wrap items-center justify-between gap-x-4 rounded-t-lg border-b px-4 sm:px-5'>
            <nav
              className='status-view-tabs flex gap-6'
              aria-label={t('System Status')}
            >
              <a
                href={localizedNavigationHref('/status-board')}
                aria-current={!history ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  void navigate({ to: '/status-board' })
                }}
              >
                <Grid2X2 size={16} aria-hidden='true' />
                {t('Service overview')}
              </a>
              <a
                href={localizedNavigationHref('/status-board/history')}
                aria-current={history ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  void navigate({ to: '/status-board/history' })
                }}
              >
                <Clock3 size={16} aria-hidden='true' />
                {t('Incidents')}
                <span className='status-count'>{incidents.length}</span>
              </a>
            </nav>
            <span className='date-range status-date-control'>
              {!viewingToday ? (
                <button
                  type='button'
                  className='status-today-button'
                  onClick={() => setIncidentDate(new Date())}
                >
                  {t('Today')}
                </button>
              ) : null}
              {!fixedDay ? (
                <select
                  aria-label={t('Time range')}
                  value={windowKey}
                  onChange={(event) =>
                    setWindowKey(event.target.value as StatusWindow)
                  }
                >
                  <option value='3h'>{t('Last 3 hours')}</option>
                  <option value='12h'>{t('Last 12 hours')}</option>
                  <option value='24h'>{t('Last 24 hours')}</option>
                </select>
              ) : null}
              <button
                className='range-arrow'
                type='button'
                aria-label={t('Previous day')}
                onClick={() =>
                  setIncidentDate((date) => {
                    const previous = new Date(date)
                    previous.setDate(previous.getDate() - 1)
                    return previous < getHistoryCutoffDate()
                      ? getHistoryCutoffDate()
                      : previous
                  })
                }
                disabled={
                  formatDateKey(incidentDate) <=
                  formatDateKey(getHistoryCutoffDate())
                }
              >
                <span className='arrow-icon previous' aria-hidden='true' />
              </button>
              <span>
                {fixedDay
                  ? monthLabel
                  : formatRangeEndingAt(new Date(rangeEnd), windowHours)}
              </span>
              <button
                className='range-arrow'
                type='button'
                aria-label={t('Next day')}
                disabled={
                  formatDateKey(incidentDate) >= formatDateKey(new Date())
                }
                onClick={() =>
                  setIncidentDate((date) => {
                    const next = new Date(date)
                    next.setDate(next.getDate() + 1)
                    return next
                  })
                }
              >
                <span className='arrow-icon next' aria-hidden='true' />
              </button>
            </span>
          </div>
          {showOverallSuccessRate && !history ? (
            <OverallRateCard
              stats={stats}
              hours={windowHours}
              barCount={getOverallBarCount(isMobile)}
              t={t}
              locale={locale}
              onShowTooltip={showTooltip}
              onHideTooltip={hideTooltip}
              rangeEnd={rangeEnd}
            />
          ) : null}
          {!history ? (
            <div className='p-4 sm:p-6'>
              {serviceStates.size > 0 ? (
                <div
                  className='service-filters mb-5 flex flex-wrap gap-x-5 gap-y-2 border-b'
                  role='group'
                  aria-label={t('System Status')}
                >
                  <button
                    type='button'
                    aria-pressed={serviceFilter === 'all'}
                    onClick={() => setServiceFilter('all')}
                  >
                    {t('All services')}
                    <span> {serviceStates.size}</span>
                  </button>
                  <button
                    type='button'
                    aria-pressed={serviceFilter === 'attention'}
                    onClick={() => setServiceFilter('attention')}
                  >
                    <Activity size={14} aria-hidden='true' />
                    {t('Needs attention')}
                    <span> {attentionCount}</span>
                  </button>
                  <button
                    type='button'
                    aria-pressed={serviceFilter === 'unknown'}
                    onClick={() => setServiceFilter('unknown')}
                  >
                    {t('No data')}
                    <span> {unknownCount}</span>
                  </button>
                </div>
              ) : null}
              <div className='theme-blocks grid items-start gap-x-8 gap-y-8'>
                {visibleBlocks.map((block) => (
                  <section className='theme-block min-w-0' key={block.key}>
                    <header className='theme-heading mb-1 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 pb-3'>
                      <div className='flex min-w-0 items-center gap-2'>
                        <span
                          className='status-category-icon grid size-4 shrink-0 place-items-center'
                          aria-hidden='true'
                        >
                          <Network size={16} strokeWidth={1.6} />
                        </span>
                        <div className='flex min-w-0 items-center gap-2'>
                          <div className='flex min-w-0 items-center gap-1.5'>
                            <h2 className='text-xs font-medium [overflow-wrap:anywhere]'>
                              {block.title || t('Groups')}
                            </h2>
                            <button
                              type='button'
                              className='info-icon shrink-0'
                              aria-label={`${block.title} · ${t('Linked groups')}`}
                              onClick={() =>
                                setGroupDetails({
                                  title: block.title,
                                  rows:
                                    themeBlocks.find(
                                      (item) => item.key === block.key
                                    )?.rows || block.rows,
                                })
                              }
                            >
                              <Info size={14} aria-hidden='true' />
                            </button>
                          </div>
                          <span className='status-description text-xs tabular-nums'>
                            {block.rows.length}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`status-pill ${overallStatusFromRate(block.rows)}`}
                      >
                        {statusText(overallStatusFromRate(block.rows), t)}
                      </span>
                    </header>
                    <div className='component-list grid min-w-0'>
                      {block.visibleRows.map((stat) => (
                        <GroupRow
                          key={String(stat.group)}
                          stat={stat}
                          hours={windowHours}
                          barCount={barCount}
                          t={t}
                          locale={locale}
                          onShowTooltip={showTooltip}
                          onHideTooltip={hideTooltip}
                          displayNames={groupDisplayNames}
                          language={i18n.language}
                          rangeEnd={rangeEnd}
                          onDetails={(stat) =>
                            setGroupDetails({
                              title: displayGroupName(stat.group),
                              rows: [stat],
                            })
                          }
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
              {!visibleBlocks.length ? (
                <div className='empty-state' role='status'>
                  <p>
                    {serviceStates.size > 0
                      ? t('No matching results')
                      : t('No monitoring data yet')}
                  </p>
                  {serviceFilter !== 'all' ? (
                    <button
                      className='status-today-button mt-3'
                      type='button'
                      onClick={() => setServiceFilter('all')}
                    >
                      {t('All services')}
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div className='status-description mt-6 flex flex-wrap justify-between gap-3 border-t pt-4 text-xs'>
                <div className='flex flex-wrap gap-4'>
                  {(
                    ['operational', 'degraded', 'outage', 'unknown'] as const
                  ).map((state) => (
                    <span key={state} className='flex items-center gap-1.5'>
                      <i className={`status-dot ${state}`} />
                      {statusText(state, t)}
                    </span>
                  ))}
                </div>
                <span>
                  {t('Groups')} ·{' '}
                  {
                    new Set(
                      visibleBlocks.flatMap((block) =>
                        block.visibleRows.map((stat) => stat.group)
                      )
                    ).size
                  }
                </span>
              </div>
            </div>
          ) : (
            <section
              className='history-view p-4 sm:p-6'
              aria-labelledby='historyTitle'
            >
              <div className='history-title-row'>
                <h2 id='historyTitle'>{t('Incidents')}</h2>
                <div className='history-controls'>
                  <select
                    className='event-filter'
                    aria-label={t('Filter events by service')}
                    value={eventFilter}
                    onChange={(event) => setEventFilter(event.target.value)}
                  >
                    <option value='all'>{t('All services')}</option>
                    {stats.map((item) => (
                      <option
                        key={String(item.group)}
                        value={String(item.group)}
                        title={displayGroupName(item.group)}
                      >
                        {displayGroupName(item.group)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className='incident-list'>
                {formatDateKey(incidentDate) <
                  formatDateKey(getHistoryCutoffDate()) ||
                filteredIncidents.length === 0 ? (
                  <p className='empty-state'>{t('No active incidents')}</p>
                ) : (
                  filteredIncidents.map((item) => (
                    <div className='incident-day' key={String(item.group)}>
                      <div className='incident-date'>
                        <time dateTime={formatDateKey(incidentDate)}>
                          {formatIncidentDate(incidentDate, locale)}
                        </time>
                      </div>
                      <div
                        className={`incident-card ${statusKind(item.status)}`}
                      >
                        <div className='incident-copy'>
                          <h2>
                            {displayGroupName(item.group)} ·{' '}
                            {statusText(statusKind(item.status), t)}
                          </h2>
                          <p>
                            {formatPercent(item.success_rate)} ·{' '}
                            {t('Average latency')}{' '}
                            {formatLatencyLabel(item.avg_use_time, t)}
                          </p>
                          {errorReason(item) ? (
                            <p
                              className='incident-reason'
                              title={errorReason(item)}
                            >
                              <strong>{t('Error reason')}:</strong>{' '}
                              {errorReason(item)}
                            </p>
                          ) : null}
                          <time>
                            {formatRangeEndingAt(
                              history
                                ? new Date(
                                    incidentDate.getFullYear(),
                                    incidentDate.getMonth(),
                                    incidentDate.getDate() + 1
                                  )
                                : new Date(),
                              windowHours
                            )}
                          </time>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
          {!history ? (
            <div className='status-bottom-grid grid border-t md:grid-cols-2'>
              <AvailabilityTrend
                stats={stats}
                hours={windowHours}
                t={t}
                rangeEnd={rangeEnd}
              />
              <section className='status-latest border-t p-5 sm:p-6 md:border-t-0 md:border-l'>
                <h2 className='status-description flex items-center gap-2 text-sm'>
                  <Clock3 className='size-4' aria-hidden='true' />
                  {t('Latest update')}
                </h2>
                <p className='mt-5 text-sm font-semibold'>
                  {incidents[0]
                    ? statusMessage(statusKind(incidents[0].status), t)
                    : statusMessage(overall, t)}
                </p>
                {incidents[0] ? (
                  <p className='status-description mt-3 text-xs leading-6'>
                    {displayGroupName(incidents[0].group)}
                    {errorReason(incidents[0])
                      ? ` · ${errorReason(incidents[0])}`
                      : null}
                  </p>
                ) : null}
                <a
                  className='status-accent mt-4 inline-block text-xs font-semibold'
                  href={localizedNavigationHref('/status-board/history')}
                  onClick={(event) => {
                    event.preventDefault()
                    void navigate({ to: '/status-board/history' })
                  }}
                >
                  {t('View incidents')} →
                </a>
              </section>
            </div>
          ) : null}
        </section>
        <Dialog
          open={groupDetails !== null}
          onOpenChange={(open) => {
            if (!open) setGroupDetails(null)
          }}
        >
          <DialogContent
            className='status-group-dialog max-h-[85dvh] overflow-y-auto'
            showCloseButton={false}
          >
            <div className='flex items-center justify-between gap-4'>
              <DialogTitle>{groupDetails?.title}</DialogTitle>
              <button
                type='button'
                onClick={() => setGroupDetails(null)}
                aria-label={t('Close')}
                className='grid size-8 place-items-center text-xl'
              >
                ×
              </button>
            </div>
            <DialogDescription>{t('Linked groups')}</DialogDescription>
            <div className='grid gap-3'>
              {groupDetails?.rows.map((stat) => (
                <section key={stat.group} className='rounded-lg border p-3.5'>
                  <h3 className='text-sm font-medium [overflow-wrap:anywhere]'>
                    {displayGroupName(stat.group)}
                  </h3>
                  {displayGroupName(stat.group) !== stat.group && (
                    <p className='text-muted-foreground mt-1 text-xs break-all'>
                      {stat.group}
                    </p>
                  )}
                  <p className='mt-3 text-xs'>
                    {t('Group ratio')} ×{stat.group_ratio ?? '—'}
                  </p>
                </section>
              ))}
            </div>
          </DialogContent>
        </Dialog>

        <footer className='site-footer'>
          <p>
            {t(
              'Availability metrics are based on aggregated real request results.'
            )}
          </p>
        </footer>

        <div
          ref={tooltipRef}
          className={`hover-tooltip ${tooltip ? 'visible' : ''}`}
          hidden={!tooltip}
          role='tooltip'
          style={
            tooltip
              ? {
                  transform: `translate3d(${tooltip.left}px, ${tooltip.top}px, 0)`,
                }
              : undefined
          }
        >
          {tooltip ? (
            <div className='chart-tooltip'>
              <div className='tooltip-date'>{tooltip.date}</div>
              <div className='tooltip-result'>
                <StatusIcon status={tooltip.status} />
                <strong>{tooltip.statusLabel}</strong>
                <span className='tooltip-latency'>{tooltip.latency}</span>
              </div>
              {tooltip.status !== 'operational' ? (
                <div className='tooltip-error'>
                  <span>{t('Issue detected')}</span>
                  <p>{tooltip.message}</p>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  )
}
