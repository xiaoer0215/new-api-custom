import {
  CalendarDays,
  ChartColumn,
  Coins,
  Equal,
  HandCoins,
  Minus,
  ReceiptText,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

import { Segments } from './controls'
import { useMarginFormat } from './format'
import { metrics, scale, type Report } from './ledger'
import type { ChangeSearch, MarginSearch } from './search'
import { UnallocatedCosts } from './unallocated-costs'

type SummaryProps = {
  data: Report
  search: MarginSearch
  change: ChangeSearch
}

export function MarginSummary({ data, search, change }: SummaryProps) {
  const { t } = useTranslation()
  const { date, money, percent, metricLabels, locale } = useMarginFormat()
  const { span, summary, ready, entries, partial } = data
  const daily = search.basis === 'daily' || (!search.basis && span.full)
  const basisLabels = [
    span.full ? t('Full month total') : t('Monthly equivalent'),
    t('Per day'),
  ]
  const negative = summary.margin != null && summary.margin < 0
  const icons = [
    ReceiptText,
    Coins,
    HandCoins,
    negative ? TrendingDown : TrendingUp,
  ]
  const colors = [
    'var(--blue)',
    'var(--gold)',
    'var(--violet)',
    negative ? 'var(--negative)' : 'var(--positive)',
  ]
  const pending = entries.length - ready.length
  const estimates = (ready.length ? ready : entries).reduce(
    (sum, row) =>
      row.source === 'estimate' && row.cost !== null ? sum + row.cost : sum,
    0
  )
  const share =
    summary.commission !== null && summary.price > 0
      ? summary.commission / summary.price
      : null
  const notes = [
    t('{{ready}} reconciled · {{pending}} pending', {
      ready: ready.length.toLocaleString(locale),
      pending: pending.toLocaleString(locale),
    }),
    summary.cost == null
      ? t('Pending reconciliation')
      : `${t('Estimated portion')} ${money(estimates)}`,
    `${t('Share of spend')} ${percent(share)}`,
    `${t('Margin rate')} ${percent(summary.rate)}`,
  ]
  const interval =
    span.days === 1
      ? date(span.start)
      : `${date(span.start)} – ${date(span.end - 1)}`
  let formula = `${t('Period total')} ÷ ${t('{{count}} days', { count: span.days })}`
  if (!daily && span.full) {
    formula = t('Full month total')
  } else if (!daily) {
    formula += ` × ${t('{{count}} days', { count: span.monthDays })}`
  }

  return (
    <Card className='margin-summary'>
      <div className='margin-metrics'>
        {metrics.map((key, index) => {
          const Icon = icons[index]
          const amount = summary[key]
          const color = index >= 2 && amount != null ? colors[index] : undefined
          const value = money(amount)
          return (
            <div key={key} data-loss={index === 3 && negative}>
              {index > 0 && (
                <span className='margin-operator' aria-hidden>
                  {index === 3 ? <Equal size={13} /> : <Minus size={13} />}
                </span>
              )}
              <h2 className='flex items-center gap-2 text-[13px] font-medium'>
                <span
                  style={{ color: colors[index] }}
                  className='tint grid size-6 shrink-0 place-items-center rounded-md'
                >
                  <Icon size={15} aria-hidden />
                </span>
                {metricLabels[index]}
              </h2>
              <p
                className='margin-figure'
                style={{ color }}
                data-long={value.length > 11}
              >
                {value}
              </p>
              <div className='quiet text-xs leading-5'>{notes[index]}</div>
              <div className='margin-equivalent'>
                <span className='quiet'>{basisLabels[Number(daily)]}</span>
                <b style={{ color }}>
                  {money(scale(amount, span, daily, partial), key === 'cost')}
                </b>
              </div>
            </div>
          )
        })}
      </div>
      <div className='margin-period-tools'>
        <Segments
          options={basisLabels}
          label={t('Projection basis')}
          index={Number(daily)}
          change={(index) => change({ basis: index ? 'daily' : 'monthly' })}
        />
        <div className='margin-period-date'>
          <CalendarDays size={14} aria-hidden />
          <span>
            {span.full && `${span.key.slice(0, 4)}/`}
            {interval}
          </span>
          <span>·</span>
          <span>{formula}</span>
          {!span.full && !daily && (
            <span className='hidden xl:inline'>
              · {t('For reference only')}
            </span>
          )}
        </div>
        <Button
          className='ml-auto h-8 text-[var(--blue)]'
          variant='ghost'
          size='sm'
          aria-haspopup='dialog'
          onClick={() => change({ panel: 'compare' })}
        >
          <ChartColumn />
          {t('Period comparison')}
        </Button>
      </div>
      {(partial || (pending > 0 && ready.length > 0)) && (
        <div
          role='status'
          className='border-t px-4 py-2 text-xs text-[var(--gold)]'
        >
          {partial &&
            t(
              'Historical retention is incomplete. Some records remain pending reconciliation.'
            )}
          {pending > 0 &&
            ready.length > 0 &&
            t('Only reconciled calls are included in the totals.')}
        </div>
      )}
      {data.unallocatedCosts.length > 0 && (
        <UnallocatedCosts intervals={data.unallocatedCosts} />
      )}
    </Card>
  )
}
