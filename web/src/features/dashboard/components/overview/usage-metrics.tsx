import { Link } from '@tanstack/react-router'
import {
  ArrowLeftRight,
  Coins,
  Layers,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { useId, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import {
  previousTotal,
  type UsageMetric,
  type UsagePoint,
} from '@/features/dashboard/lib/overview-usage'
import { toIntlLocale } from '@/i18n/languages'
import { formatBillingCurrencyFromQuota } from '@/lib/currency'
import { formatCredits, formatNumber } from '@/lib/format'
import type { AuthUser } from '@/stores/auth-store'

type Metric = 'tokens' | 'requests' | 'credits'
type MetricsProps = {
  user: AuthUser | null
  days: UsagePoint[]
  total: UsagePoint
  recent: number
  history: UsagePoint[]
  ready: boolean
  metric: UsageMetric | 'all'
  select: (key: Metric) => void
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const id = useId()
  const max = Math.max(...values)
  if (!max || values.length < 2) return null
  const min = Math.min(...values) * 0.82
  const dx = 98 / (values.length - 1)
  const y = values.map((value) => 36 - (32 * (value - min)) / (max - min))
  let line = `M1 ${y[0]}`
  for (let i = 1; i < y.length; i++) {
    const mid = 1 + (i - 0.5) * dx
    line += ` C${mid} ${y[i - 1]} ${mid} ${y[i]} ${1 + i * dx} ${y[i]}`
  }
  return (
    <svg
      aria-hidden='true'
      viewBox='-2 0 105 42'
      preserveAspectRatio='none'
      className='usage-spark'
    >
      <defs>
        <linearGradient id={id} x1='0' x2='0' y1='0' y2='1'>
          <stop stopColor={color} stopOpacity={0.25} />
          <stop offset='1' stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line}V40H1Z`} fill={`url(#${id})`} />
      <path
        d={line}
        stroke={color}
        strokeWidth={1.8}
        fill='none'
        vectorEffect='non-scaling-stroke'
      />
      <circle cx={99} cy={y.at(-1)} r={2.2} fill={color} />
    </svg>
  )
}

function Change(props: { previous: number | null; value: number }) {
  const { t, i18n } = useTranslation()
  if (props.previous === null) return <span>—</span>
  if (!props.previous) return <span>{t('Previous period has no usage')}</span>
  const change = props.value / props.previous - 1
  const icon =
    change >= 0 ? (
      <TrendingUp className='size-3.5' />
    ) : (
      <TrendingDown className='size-3.5' />
    )
  return (
    <>
      {t('vs. previous period')}
      <span
        className={
          change >= 0
            ? 'inline-flex items-center gap-1 text-teal-700 dark:text-teal-400'
            : 'inline-flex items-center gap-1 text-orange-700 dark:text-orange-400'
        }
      >
        {change !== 0 && icon}
        {Math.abs(change).toLocaleString(toIntlLocale(i18n.language), {
          style: 'percent',
          maximumFractionDigits: 1,
        })}
      </span>
    </>
  )
}

function WalletArtwork() {
  const id = useId()
  return (
    <svg aria-hidden='true' viewBox='0 0 88 58' className='usage-wallet-art'>
      <defs>
        <linearGradient id={id} x1='0' x2='1' y1='0' y2='1'>
          <stop stopColor='#79bbff' />
          <stop offset='1' stopColor='#316bed' />
        </linearGradient>
      </defs>
      <g transform='rotate(12 48 24)'>
        <rect x='22' y='6' width='56' height='35' rx='5' fill='#98c1ff' />
        <path d='M22 13h56v6H22z' fill='#d7eaff' />
      </g>
      <g transform='rotate(-9 36 34)'>
        <rect x='8' y='15' width='58' height='37' rx='5' fill={`url(#${id})`} />
        <rect x='15' y='23' width='10' height='7' rx='2' fill='#ffe098' />
        <path
          d='M16 43h15m5 0h4'
          stroke='white'
          strokeWidth='2.5'
          strokeLinecap='round'
          opacity='.86'
        />
        <circle cx='51' cy='38' r='5' fill='white' opacity='.56' />
        <circle cx='56' cy='38' r='5' fill='white' opacity='.8' />
      </g>
    </svg>
  )
}

export function UsageMetrics(props: MetricsProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const remain = props.user?.quota
  const balance = formatBillingCurrencyFromQuota(remain, {
    digitsLarge: 2,
    digitsSmall: 2,
    abbreviate: false,
  })
  const titleId = useId()
  const estimateBasis = t('Based on Credits used in the past 24 hours.')
  let estimate = ''
  if (props.ready && remain != null && remain > 0 && props.recent > 0) {
    const days = Math.floor(remain / props.recent)
    estimate =
      days < 1
        ? t('Estimated to last less than a day')
        : t('Estimated to last {{duration}}', {
            duration: new Intl.NumberFormat(locale, {
              style: 'unit',
              unit: 'day',
              unitDisplay: 'long',
            }).format(days),
          })
  }
  const metrics = [
    ['tokens', t('Total tokens'), Layers],
    ['requests', t('Requests'), ArrowLeftRight],
    ['credits', t('Credits used'), Coins],
  ] as const
  return (
    <div className='usage-counters grid min-w-0 gap-3 sm:gap-4'>
      {metrics.map(([key, label, Icon]) => {
        const color = `var(--usage-${key})`
        const value = props.total[key]
        const number =
          key === 'requests' && value < 100_000
            ? formatNumber(value, locale)
            : formatCredits(value)
        return (
          <button
            type='button'
            className='usage-counter bg-card rounded-md border'
            style={{ '--metric-color': color } as CSSProperties}
            aria-pressed={props.metric === key}
            key={key}
            onClick={() => props.select(key)}
          >
            <span className='flex items-center gap-2 font-medium'>
              <span className='usage-symbol'>
                <Icon aria-hidden='true' className='size-4' />
              </span>
              {label}
            </span>
            <span className='usage-counter-value'>
              <strong
                title={props.ready ? formatNumber(value, locale) : undefined}
              >
                {props.ready ? number : '—'}
              </strong>
              {props.ready && (
                <Sparkline
                  values={props.days.slice(-14).map((d) => d[key])}
                  color={color}
                />
              )}
            </span>
            <span className='usage-footnote'>
              {props.ready && key === 'credits' && (
                <>≈ {formatBillingCurrencyFromQuota(value)}</>
              )}
              {props.ready && key !== 'credits' && (
                <Change
                  previous={previousTotal(
                    props.history,
                    props.days.length,
                    key
                  )}
                  value={value}
                />
              )}
            </span>
          </button>
        )
      })}
      <div
        role='group'
        aria-labelledby={titleId}
        className='usage-balance-card bg-card min-w-0 rounded-md border'
      >
        <div className='usage-balance-header flex flex-wrap items-center justify-between gap-2'>
          <span
            id={titleId}
            className='flex min-w-0 items-center gap-2 font-medium'
          >
            <span className='usage-symbol'>
              <Wallet aria-hidden='true' className='size-4' />
            </span>
            {t('Current Balance')}
          </span>
          <Link
            to='/wallet'
            className='overview-wallet-link inline-flex min-h-8 items-center justify-center rounded-md border border-blue-200 bg-white/90 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:border-blue-300/30 dark:bg-slate-900/65 dark:text-blue-300 dark:hover:bg-slate-800'
          >
            {t('Go to wallet')}
          </Link>
        </div>
        <span className='usage-counter-value'>
          <strong className='text-blue-700 dark:text-blue-300'>
            {remain == null ? '—' : balance}
          </strong>
          <WalletArtwork />
        </span>
        {remain != null && (
          <span className='usage-footnote'>
            <span
              className='text-foreground font-medium'
              title={formatNumber(remain, locale)}
            >
              {formatCredits(remain)} {t('Credits')}
            </span>
            {estimate && <span title={estimateBasis}>{estimate}</span>}
          </span>
        )}
      </div>
    </div>
  )
}
