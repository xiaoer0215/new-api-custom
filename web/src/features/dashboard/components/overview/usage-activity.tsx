import { CircleQuestionMark, History } from 'lucide-react'
import {
  Fragment,
  useMemo,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { useTranslation } from 'react-i18next'

import {
  localDay,
  type UsageMetric,
  type UsagePoint,
} from '@/features/dashboard/lib/overview-usage'
import { toIntlLocale } from '@/i18n/languages'
import { formatBillingCurrencyFromQuota } from '@/lib/currency'
import { formatCredits, formatNumber } from '@/lib/format'

import './usage-activity.css'

export type ActivityDay = UsagePoint

type ActivityProps = {
  days: ActivityDay[]
  metric: UsageMetric
  onSelect: (timestamp: number) => void
  logRangeDays?: number
}

const DETAIL_RETENTION_DAYS = 90

function firstLogDay(days: number) {
  return localDay(Date.now() / 1000, 1 - days)
}

function navigateDate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
  const current = event.currentTarget
  const calendar = current.parentElement
  if (!calendar) return
  const buttons = calendar.querySelectorAll('button')
  const short = current.hasAttribute('data-date')
  const step = short ? 1 : 7
  const row = short
    ? getComputedStyle(calendar).gridTemplateColumns.split(' ').length
    : 1
  const nextIndex: Record<string, number> = {
    ArrowLeft: index - step,
    ArrowRight: index + step,
    ArrowUp: index - row,
    ArrowDown: index + row,
    Home: 0,
    End: buttons.length - 1,
  }
  if (!Object.hasOwn(nextIndex, event.key)) return
  event.preventDefault()
  buttons[nextIndex[event.key]]?.focus()
}

function ActivityGrid({
  days,
  metric,
  onSelect,
  retainedDays,
  logNotice,
}: ActivityProps & { retainedDays: number; logNotice: string }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const [preview, setPreview] = useState<{
    timestamp: number
    x: number
    y: number
  } | null>(null)
  const [focus, setFocus] = useState<number>()
  const oldest = firstLogDay(retainedDays)
  const split = metric === 'input' || metric === 'output'
  const splitLabel = metric === 'input' ? t('Input tokens') : t('Output tokens')
  const short = days.length <= 7 || days.length === 30 || split
  const offset = (new Date(days[0].timestamp * 1000).getDay() + 6) % 7
  const weeks = Math.ceil((offset + days.length) / 7)
  const half = Math.ceil(weeks / 2)
  const shortWeekday = new Intl.DateTimeFormat(locale, { weekday: 'short' })
  const dateLabel = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
  const number = new Intl.NumberFormat(locale)
  const selected =
    preview && days.find((day) => day.timestamp === preview.timestamp)
  const focused =
    days.find((day) => day.timestamp === focus)?.timestamp ??
    days.at(-1)?.timestamp

  const cells = useMemo(() => {
    const values = days
      .map((day) => day[metric])
      .filter((n) => n > 0)
      .sort((a, b) => a - b)
    // Keep zero days neutral and use quantiles so a single large request
    // doesn't hide the difference between the other active days.
    const thresholds = [0.23, 0.48, 0.72, 0.9].map(
      (p) => values[Math.floor((values.length - 1) * p)]
    )
    const language = toIntlLocale(i18n.language)
    const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium' })
    const month = new Intl.DateTimeFormat(language, { month: 'short' })
    const monthIndex = new Intl.NumberFormat(language, {
      minimumIntegerDigits: 2,
    })
    const fmt = new Intl.NumberFormat(language)
    const show = (target: HTMLButtonElement, timestamp: number) => {
      setPreview({
        timestamp,
        x: target.offsetLeft + target.offsetWidth / 2,
        y: target.offsetTop,
      })
    }

    return days.map((day, index) => {
      const d = new Date(day.timestamp * 1000)
      const column = Math.floor((index + offset) / 7)
      const row = (index + offset) % 7
      const value = day[metric]
      const level =
        value > 0 ? 1 + thresholds.filter((v) => value > v).length : 0
      const style = {
        '--week': column + 2,
        '--day': row + 2,
        '--part': column >= half ? 1 : 0,
      } as CSSProperties
      const expired = day.timestamp < oldest
      const detail = split ? `${fmt.format(value)} ${splitLabel} · ` : ''
      const aria = `${date.format(d)} · ${detail}${fmt.format(day.tokens)} ${t('Tokens')} · ${fmt.format(day.requests)} ${t('Requests')} · ${fmt.format(day.credits)} ${t('Credits')} · ${expired ? logNotice : t('Usage logs')}`
      return (
        <Fragment key={day.timestamp}>
          {!short && d.getDate() === 1 && (
            <span
              aria-hidden='true'
              className='usage-month'
              style={style}
              data-end={column >= weeks - 2}
              data-middle={column < half && column >= half - 2}
            >
              <span className='usage-month-name'>{month.format(d)}</span>
              <span className='usage-month-number'>
                {monthIndex.format(d.getMonth() + 1)}
              </span>
            </span>
          )}
          <button
            type='button'
            className='usage-day'
            aria-label={aria}
            aria-disabled={expired || undefined}
            data-date={short ? monthIndex.format(d.getDate()) : undefined}
            data-level={level}
            style={style}
            tabIndex={day.timestamp === focused ? 0 : -1}
            onClick={() => {
              // The date can roll over between overview refreshes.
              if (day.timestamp >= firstLogDay(retainedDays)) {
                onSelect(day.timestamp)
              }
            }}
            onFocus={(event) => {
              setFocus(day.timestamp)
              show(event.currentTarget, day.timestamp)
            }}
            onBlur={() => setPreview(null)}
            onMouseEnter={(event) => show(event.currentTarget, day.timestamp)}
            onMouseLeave={() => setPreview(null)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setPreview(null)
              else navigateDate(event, index)
            }}
          />
        </Fragment>
      )
    })
  }, [
    days,
    metric,
    split,
    splitLabel,
    short,
    i18n.language,
    t,
    offset,
    half,
    weeks,
    focused,
    onSelect,
    oldest,
    retainedDays,
    logNotice,
  ])

  return (
    <div
      role='group'
      aria-label={t('Usage logs')}
      className='usage-calendar text-muted-foreground relative min-w-0 text-[11px]'
      data-short={short}
      data-split={weeks > 27}
      style={
        {
          '--weeks': weeks,
          '--half': half,
          '--days': days.length,
        } as CSSProperties
      }
    >
      {[0, 1].map((part) =>
        [0, 2, 4, 6].map((day) => (
          <span
            key={part * 7 + day}
            aria-hidden='true'
            className='usage-weekday'
            data-part={part}
            style={{ '--day': day + 2, '--part': part } as CSSProperties}
          >
            {shortWeekday.format(new Date(2024, 0, 1 + day))}
          </span>
        ))
      )}
      {cells}
      {preview && selected && (
        <div
          role='tooltip'
          className='usage-activity-tip pointer-events-none absolute z-10 grid -translate-y-full gap-1 rounded-md bg-slate-900 px-3 py-2 text-xs text-white shadow-lg dark:bg-slate-100 dark:text-slate-900'
          style={
            { '--x': `${preview.x}px`, top: preview.y - 8 } as CSSProperties
          }
        >
          <strong>{dateLabel.format(selected.timestamp * 1000)}</strong>
          {split && (
            <span>
              {number.format(selected[metric])} {splitLabel}
            </span>
          )}
          <span>
            {number.format(selected.tokens)} {t('Tokens')} ·{' '}
            {number.format(selected.requests)} {t('Requests')}
          </span>
          <span>
            {number.format(selected.credits)} {t('Credits')} ≈{' '}
            {formatBillingCurrencyFromQuota(selected.credits)}
          </span>
          <span className='opacity-80'>
            {selected.timestamp < oldest
              ? logNotice
              : t('Select a day to view its usage logs.')}
          </span>
        </div>
      )}
    </div>
  )
}

export function UsageActivity(props: ActivityProps) {
  const { t, i18n } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const days = props.days
  const last = days.at(-1)
  if (!last) {
    return (
      <p className='text-muted-foreground bg-card rounded-md border p-5 text-center text-sm'>
        {t('No data available')}
      </p>
    )
  }
  const locale = toIntlLocale(i18n.language)
  const dayCount = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'day',
    unitDisplay: 'long',
  })
  const retainedDays = Math.min(
    DETAIL_RETENTION_DAYS,
    props.logRangeDays ?? DETAIL_RETENTION_DAYS
  )
  const logNotice = t(
    'Detailed logs are available for the last {{period}} only.',
    {
      period: dayCount.format(retainedDays),
    }
  )
  const range = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
  const total = days.reduce((sum, day) => sum + day[props.metric], 0)
  const active = days.filter((day) => day.requests > 0).length
  let streak = 0
  while (days[days.length - 1 - streak]?.requests > 0) streak++
  const labels = {
    tokens: t('Tokens'),
    input: t('Input tokens'),
    output: t('Output tokens'),
    requests: t('Requests'),
    credits: t('Credits'),
  }
  const stats = [
    [t('Active days'), dayCount.format(active)],
    [t('Current streak'), dayCount.format(streak)],
    [
      t('Daily average usage'),
      formatCredits(total / days.length),
      formatNumber(total / days.length, locale),
    ],
    [t('Total'), formatCredits(total), formatNumber(total, locale)],
  ]

  return (
    <section
      className='usage-activity bg-card min-w-0 rounded-md border p-3.5 tabular-nums sm:px-5 sm:py-4'
      aria-label={t('API activity')}
      data-metric={props.metric}
      style={{ '--heat-5': `var(--usage-${props.metric})` } as CSSProperties}
    >
      <header className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
          <h3 className='text-[15px] font-semibold'>{t('API activity')}</h3>
          <button
            type='button'
            className='text-muted-foreground hover:text-foreground p-0.5'
            aria-label={t('API activity')}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <CircleQuestionMark className='size-3.5' />
          </button>
          <span className='text-muted-foreground text-xs'>
            {range.formatRange(days[0].timestamp * 1000, last.timestamp * 1000)}{' '}
            · {labels[props.metric]}
          </span>
          <span className='text-muted-foreground inline-flex items-center gap-1 text-xs'>
            <History aria-hidden='true' className='size-3.5 shrink-0' />
            {logNotice}
          </span>
        </div>
        <div className='text-muted-foreground flex items-center gap-1 text-[11px]'>
          {t('Less')}
          {[0, 1, 2, 3, 4, 5].map((level) => (
            <i
              key={level}
              data-level={level}
              className='size-2.5 rounded-[2px] sm:size-3'
            />
          ))}
          {t('More')}
        </div>
      </header>
      {expanded && (
        <p className='text-muted-foreground mt-2 text-xs leading-5'>
          {t(
            'Days with at least one request count as active. The daily average includes all days in the period.'
          )}
        </p>
      )}
      <div className='usage-activity-body mt-3 grid items-center gap-4'>
        <dl className='usage-activity-stats grid min-w-0 grid-cols-2 gap-x-2 gap-y-3'>
          {stats.map(([title, value, fullValue]) => (
            <div
              key={title}
              className='row-span-2 grid min-w-0 grid-rows-subgrid gap-y-0'
            >
              <dt className='text-muted-foreground text-xs'>{title}</dt>
              <dd
                title={fullValue}
                className='mt-1 text-base font-semibold tracking-tight sm:text-lg [&[title]]:whitespace-nowrap'
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <ActivityGrid
          {...props}
          retainedDays={retainedDays}
          logNotice={logNotice}
        />
      </div>
    </section>
  )
}
