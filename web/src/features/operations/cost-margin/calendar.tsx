import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'

import { Segments } from './controls'
import { useMarginFormat } from './format'
import {
  calendarDate,
  metrics,
  monthKey,
  monthStart,
  moveMonth,
  scale,
  type Metric,
  type Report,
} from './ledger'

import './calendar.css'

interface MonthPickerProps {
  current: string
  selected?: string
  earliest: number
  choose: (month: string) => void
}

function monthFormatter(locale: string, options: Intl.DateTimeFormatOptions) {
  const formatter = new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: 'UTC',
  })
  return (month: string) => formatter.format(calendarDate(monthStart(month)))
}

export function MonthPicker({
  current,
  selected,
  earliest,
  choose,
}: MonthPickerProps) {
  const { t } = useTranslation()
  const { locale } = useMarginFormat()
  const anchor = selected || current
  const first = earliest > 0 ? monthKey(earliest) : current
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(Number(anchor.slice(0, 4)))
  const monthName = monthFormatter(locale, { month: 'long', year: 'numeric' })
  const shortName = monthFormatter(locale, { month: 'short' })

  function select(key: string) {
    setOpen(false)
    choose(key)
  }

  function stepButton(delta: -1 | 1) {
    const target = moveMonth(anchor, delta)
    const previous = delta < 0
    return (
      <button
        type='button'
        aria-label={previous ? t('Previous month') : t('Next month')}
        disabled={target < first || target > current}
        onClick={() => select(target)}
      >
        {previous ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
      </button>
    )
  }

  return (
    <div className='margin-month-control' data-active={!!selected}>
      {stepButton(-1)}
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) setYear(Number(anchor.slice(0, 4)))
          setOpen(next)
        }}
      >
        <PopoverTrigger
          className='margin-month-trigger'
          aria-label={
            selected
              ? `${t('Select month')} ${monthName(selected)}`
              : t('Select month')
          }
        >
          <CalendarDays size={15} />
          <span className='max-[536px]:hidden'>
            {selected ? monthName(selected) : t('Select month')}
          </span>
          <span className='min-[536px]:hidden'>
            {selected ? selected.replace('-', '/') : t('Select month')}
          </span>
          <ChevronDown size={13} />
        </PopoverTrigger>
        <PopoverContent
          align='end'
          sideOffset={7}
          collisionPadding={10}
          className='margin-month-panel'
        >
          <PopoverTitle className='sr-only'>{t('Select month')}</PopoverTitle>
          <div className='flex items-center justify-between'>
            <button
              type='button'
              aria-label={t('Previous year')}
              disabled={year <= Number(first.slice(0, 4))}
              onClick={() => setYear(year - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <b aria-live='polite'>
              {monthFormatter(locale, { year: 'numeric' })(`${year}-01`)}
            </b>
            <button
              type='button'
              aria-label={t('Next year')}
              disabled={year >= Number(current.slice(0, 4))}
              onClick={() => setYear(year + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <div className='margin-month-grid grid grid-cols-3 gap-1.5'>
            {Array.from({ length: 12 }, (_, index) => {
              const key = `${year}-${String(index + 1).padStart(2, '0')}`
              return (
                <button
                  type='button'
                  key={key}
                  aria-label={monthName(key)}
                  aria-pressed={key === selected}
                  aria-current={key === current ? 'date' : undefined}
                  disabled={key < first || key > current}
                  onClick={() => select(key)}
                >
                  {shortName(key)}
                </button>
              )
            })}
          </div>
          <div className='margin-month-footer flex items-center justify-between border-t pt-2'>
            {stepButton(-1)}
            <button type='button' onClick={() => select(current)}>
              {t('Back to current month')}
            </button>
            {stepButton(1)}
          </div>
          {earliest > 0 && (
            <span className='text-muted-foreground text-center text-xs'>
              {t('Data coverage')} {first.replace('-', '/')} –{' '}
              {current.replace('-', '/')}
            </span>
          )}
        </PopoverContent>
      </Popover>
      {stepButton(1)}
    </div>
  )
}

interface PeriodComparisonProps {
  period: number
  windows: Report[]
  metric: Metric
  choose: (index: number) => void
  pick: (metric: Metric) => void
  onClose: () => void
}

function projectionTone(metric: Metric, amount: number | null) {
  if (amount === null) return 'text-muted-foreground'
  if (metric === 'commission') return 'text-[var(--violet)]'
  if (metric === 'margin') {
    return amount < 0 ? 'text-[var(--negative)]' : 'text-[var(--positive)]'
  }
  return 'text-[var(--blue)]'
}

export function PeriodComparison(props: PeriodComparisonProps) {
  const { t } = useTranslation()
  const { locale, money, periodLabels, metricLabels } = useMarginFormat()
  const { period, windows, metric } = props
  const selected = windows[period]
  const total = selected.summary[metric]
  const monthly = scale(total, selected.span, false, selected.partial)
  const metricIndex = metrics.indexOf(metric)
  const historical = monthFormatter(locale, { year: 'numeric', month: 'short' })
  const labels = windows.map(({ span }, index) =>
    span.full ? historical(span.key) : periodLabels[index]
  )

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <SheetContent
        showCloseButton={false}
        className='margin-compare-sheet w-full gap-0 sm:max-w-[540px]'
      >
        <div className='border-b py-4 pr-12 pl-5'>
          <SheetTitle>{t('Period comparison')}</SheetTitle>
          <SheetDescription className='mt-1 text-xs'>
            {t('Billing currency')} USD
          </SheetDescription>
          <SheetClose
            aria-label={t('Close')}
            render={
              <Button
                variant='ghost'
                className='absolute top-3 right-3'
                size='icon-sm'
              />
            }
          >
            <X />
          </SheetClose>
        </div>
        <div className='min-h-0 flex-1 overflow-auto p-4 sm:p-5'>
          <Segments
            label={t('Comparison metric')}
            options={metricLabels}
            index={metricIndex}
            change={(index) => props.pick(metrics[index])}
          />
          <section
            className='margin-comparison my-4 overflow-x-auto rounded-md border tabular-nums'
            aria-label={t('Period comparison')}
          >
            <div className='margin-comparison-row'>
              <span>{t('Period')}</span>
              <span>{t('Period total')}</span>
              <span>{t('Per day')}</span>
              <span>{t('Monthly equivalent')}</span>
            </div>
            {windows.map(({ span, summary, partial }, index) => {
              const amount = summary[metric]
              const projection = scale(amount, span, false, partial)
              return (
                <button
                  type='button'
                  key={labels[index]}
                  className='margin-comparison-row'
                  aria-current={index === period ? 'true' : undefined}
                  onClick={() => props.choose(index)}
                >
                  <span>
                    <b>{labels[index]}</b>
                    <span className='text-muted-foreground mt-1 block text-[11px]'>
                      {t('{{count}} days', { count: span.days })}
                    </span>
                  </span>
                  <span>{money(amount)}</span>
                  <span>{money(scale(amount, span, true, partial))}</span>
                  <b className={projectionTone(metric, projection)}>
                    {money(projection)}
                  </b>
                </button>
              )
            })}
          </section>
          <p className='quiet mb-5 text-xs'>
            {t('Select a period to view its trend and details.')}
          </p>
          <div className='bg-muted rounded-md p-4' aria-live='polite'>
            <h3 className='mb-2 font-semibold'>
              {labels[period]} · {metricLabels[metricIndex]}
            </h3>
            {monthly !== null ? (
              <div className='flex flex-wrap items-center gap-x-2 text-sm tabular-nums'>
                <span>
                  {money(total)} ÷ {selected.span.days} ×{' '}
                  {selected.span.monthDays}
                </span>
                <b className='text-[var(--blue)]'>≈ {money(monthly)}</b>
              </div>
            ) : (
              <span className='text-[var(--gold)]'>
                {selected.partial
                  ? t(
                      'Historical retention is incomplete. Some records remain pending reconciliation.'
                    )
                  : t('Pending reconciliation')}
              </span>
            )}
            <p className='quiet mt-2 text-xs leading-5'>
              {t('Period total ÷ days in period × days in month')}
            </p>
          </div>
          <p className='quiet mt-4 text-[13px] leading-6'>
            {t(
              'Calendar days include days without calls. Projections are for reference only and do not affect billing or commissions.'
            )}
          </p>
          <p className='mt-3 text-xs leading-5 text-[var(--gold)]'>
            {t('Today is still in progress. Projections may be low.')}
          </p>
        </div>
        <div className='flex justify-end border-t p-4'>
          <SheetClose render={<Button variant='outline' size='sm' />}>
            {t('Close')}
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  )
}
