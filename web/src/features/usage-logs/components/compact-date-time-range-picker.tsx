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
import { ArrowRight, CalendarDays, ChevronDown, Clock3 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { enUS, fr, ja, ru, vi, zhCN, zhTW } from 'react-day-picker/locale'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useMediaQuery } from '@/hooks/use-media-query'
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import dayjs from '@/lib/dayjs'
import { cn } from '@/lib/utils'

import { logRangePreset } from '../lib/usage-summary'

interface CompactDateTimeRangePickerProps {
  start?: Date
  end?: Date
  onChange: (range: { start?: Date; end?: Date }) => void
  className?: string
  short?: boolean
}

function toInputValue(date?: Date): string {
  return date ? dayjs(date).format('YYYY-MM-DDTHH:mm:ss') : ''
}

function fromInputValue(value: string): Date | undefined {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

export function CompactDateTimeRangePicker({
  start,
  end,
  onChange,
  className,
  short,
}: CompactDateTimeRangePickerProps) {
  const { t, i18n } = useTranslation()
  const doubleMonth = useMediaQuery('(min-width: 760px)')
  const language = normalizeInterfaceLanguage(i18n.language)
  const locales = { en: enUS, zhCN, zhTW, fr, ru, ja, vi }
  const locale = locales[language as keyof typeof locales] ?? enUS
  const [anchor, setAnchor] = useState<Date>()
  const [month, setMonth] = useState<Date>()
  const [open, setOpen] = useState(false)
  const [draftStart, setDraftStart] = useState(toInputValue(start))
  const [draftEnd, setDraftEnd] = useState(toInputValue(end))

  const label = useMemo(() => {
    if (!start && !end) return t('Date Range')
    const startText = start ? dayjs(start).format('YYYY-MM-DD HH:mm:ss') : '-'
    const endText = end ? dayjs(end).format('YYYY-MM-DD HH:mm:ss') : '-'
    return `${startText} ~ ${endText}`
  }, [end, start, t])

  const mobileLabel = useMemo(() => {
    if (!start || !end) return label
    if (dayjs(start).isSame(end, 'day')) {
      return `${dayjs(start).format('MM/DD HH:mm:ss')}–${dayjs(end).format('HH:mm:ss')}`
    }
    return label
  }, [start, end, label])

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setAnchor(undefined)
      setMonth(
        dayjs(end ?? start ?? new Date())
          .startOf('month')
          .subtract(doubleMonth ? 1 : 0, 'month')
          .toDate()
      )
      setDraftStart(toInputValue(start))
      setDraftEnd(toInputValue(end))
    }
    setOpen(nextOpen)
  }

  const startDate = fromInputValue(draftStart)
  const endDate = fromInputValue(draftEnd)
  const valid =
    (!draftStart || !!startDate) &&
    (!draftEnd || !!endDate) &&
    (!short || (!!startDate && !!endDate)) &&
    (!startDate || !endDate || startDate <= endDate)
  const applyDraft = () => {
    if (!valid) return
    onChange({
      start: startDate,
      end: endDate,
    })
    setOpen(false)
  }

  const applyPreset = (
    kind: 'today' | '1h' | '24h' | '7d' | 'week' | '30d' | 'month'
  ) => {
    const now = dayjs()
    const presets = {
      '1h': { start: now.subtract(1, 'hour').toDate(), end: now.toDate() },
      '24h': { start: now.subtract(24, 'hour').toDate(), end: now.toDate() },
      today: {
        start: now.startOf('day').toDate(),
        end: now.endOf('day').toDate(),
      },
      '7d': {
        start: now.subtract(6, 'day').startOf('day').toDate(),
        end: now.endOf('day').toDate(),
      },
      week: {
        start: now.startOf('week').toDate(),
        end: now.endOf('week').toDate(),
      },
      '30d': {
        start: now.subtract(29, 'day').startOf('day').toDate(),
        end: now.endOf('day').toDate(),
      },
      month: {
        start: now.startOf('month').toDate(),
        end: now.endOf('month').toDate(),
      },
    }
    const range = presets[kind]
    setDraftStart(toInputValue(range.start))
    setDraftEnd(toInputValue(range.end))
    onChange(range)
    setOpen(false)
  }

  const options = [
    ['today', t('Today')],
    ['1h', t('Last 1 hour')],
    ['24h', t('Last 24 hours')],
    ['7d', t('Last 7 days')],
    ['30d', t('Last 30 days')],
  ] as const
  const active = start && end ? logRangePreset(start, end) : undefined
  let compactLabel =
    options.find(([key]) => key === active)?.[1] ?? t('Date Range')
  if (start && end && !active) {
    compactLabel = dayjs(start).isSame(end, 'day')
      ? `${dayjs(start).format('MM/DD HH:mm')} – ${dayjs(end).format('HH:mm')}`
      : `${dayjs(start).format('YYYY/MM/DD')} – ${dayjs(end).format(dayjs(start).isSame(end, 'year') ? 'MM/DD' : 'YYYY/MM/DD')}`
  }
  const setDate = (day: Date) => {
    if (!anchor) {
      setAnchor(day)
      setDraftStart(toInputValue(dayjs(day).startOf('day').toDate()))
      setDraftEnd(toInputValue(dayjs(day).endOf('day').toDate()))
      return
    }
    const [first, last] = day < anchor ? [day, anchor] : [anchor, day]
    setDraftStart(toInputValue(dayjs(first).startOf('day').toDate()))
    setDraftEnd(toInputValue(dayjs(last).endOf('day').toDate()))
    setAnchor(undefined)
  }
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button
            type='button'
            variant='outline'
            aria-label={label}
            className={cn(
              'w-full justify-start gap-2 px-2.5 text-sm leading-5 font-normal tabular-nums',
              !start && !end && 'text-muted-foreground',
              className
            )}
          />
        }
      >
        <CalendarDays className='text-muted-foreground size-4 shrink-0' />
        {short ? (
          <>
            <span className='truncate' title={label}>
              {compactLabel}
            </span>
            <ChevronDown className='text-muted-foreground size-3.5' />
          </>
        ) : (
          <>
            <span className='hidden truncate sm:block'>{label}</span>
            <span className='min-w-0 [overflow-wrap:anywhere] whitespace-normal sm:hidden'>
              {mobileLabel}
            </span>
          </>
        )}
      </DialogTrigger>
      <DialogContent className='max-h-[92dvh] gap-0 overflow-y-auto p-0 sm:max-w-[710px]'>
        <DialogHeader className='border-b px-5 py-4'>
          <DialogTitle>{t('Date Range')}</DialogTitle>
        </DialogHeader>
        <div className='min-w-0 space-y-4 p-4 sm:p-5'>
          <div
            className='flex flex-wrap gap-1.5'
            role='group'
            aria-label={t('Date Range')}
          >
            {options.map(([key, name]) => (
              <Button
                key={key}
                size='sm'
                type='button'
                variant='outline'
                aria-pressed={key === active}
                className='aria-pressed:bg-primary/10 aria-pressed:border-primary/30 aria-pressed:text-primary h-8 grow px-2 text-xs shadow-none'
                onClick={() => applyPreset(key)}
              >
                {name}
              </Button>
            ))}
            {!short &&
              (['week', 'month'] as const).map((key) => (
                <Button
                  key={key}
                  type='button'
                  size='sm'
                  variant='outline'
                  className='h-8 grow px-2 text-xs shadow-none'
                  onClick={() => applyPreset(key)}
                >
                  {key === 'month' ? t('Current month') : t('This week')}
                </Button>
              ))}
          </div>
          <div className='flex flex-wrap items-center justify-between gap-1'>
            <h3 className='flex items-center gap-2 text-sm font-semibold'>
              <CalendarDays className='text-primary size-4' />
              {t('Custom range')}
            </h3>
          </div>
          <div className='grid min-w-0 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]'>
            <label className='text-muted-foreground grid min-w-0 gap-1.5 text-xs'>
              {t('Start Time')}
              <Input
                type='datetime-local'
                step={1}
                value={draftStart}
                aria-label={t('Start Time')}
                onChange={(e) => {
                  setAnchor(undefined)
                  setDraftStart(e.target.value)
                  if (e.target.value) setMonth(fromInputValue(e.target.value))
                }}
                className='text-foreground h-9 w-full min-w-0 text-[13px] tabular-nums'
              />
            </label>
            <ArrowRight
              aria-hidden
              className='text-muted-foreground mb-2.5 hidden size-4 sm:block'
            />
            <label className='text-muted-foreground grid min-w-0 gap-1.5 text-xs'>
              {t('End Time')}
              <Input
                type='datetime-local'
                step={1}
                value={draftEnd}
                aria-label={t('End Time')}
                onChange={(e) => {
                  setAnchor(undefined)
                  setDraftEnd(e.target.value)
                  if (e.target.value) {
                    setMonth(
                      dayjs(e.target.value)
                        .subtract(doubleMonth ? 1 : 0, 'month')
                        .toDate()
                    )
                  }
                }}
                className='text-foreground h-9 w-full min-w-0 text-[13px] tabular-nums'
              />
            </label>
          </div>
          <div className='border-t pt-3'>
            <Calendar
              mode='range'
              locale={locale}
              month={month}
              onMonthChange={setMonth}
              numberOfMonths={doubleMonth ? 2 : 1}
              selected={
                startDate && valid
                  ? { from: startDate, to: endDate }
                  : undefined
              }
              onSelect={(_, day) => setDate(day)}
              showOutsideDays={false}
              fixedWeeks
              className='mx-auto w-full max-w-[340px] bg-transparent p-0 min-[760px]:max-w-none'
              classNames={{
                root: 'relative w-full',
                months: 'relative flex w-full gap-6',
                month: 'flex w-full min-w-0 flex-col gap-3',
                day: 'group/day relative h-8 min-w-0 flex-1 p-0 text-center [&>button]:h-8 [&>button]:aspect-auto',
                range_start: 'rounded-l-md bg-primary/10',
                range_end: 'rounded-r-md bg-primary/10',
                range_middle: 'bg-primary/10 [&>button]:bg-transparent',
                today: 'font-bold text-primary [&>button]:font-semibold',
                week: 'mt-1 flex w-full',
              }}
            />
          </div>
          <div className='flex items-center justify-between gap-2'>
            {!valid ? (
              <span className='text-destructive text-xs' role='alert'>
                {t('Invalid date range')}
              </span>
            ) : (
              <span className='text-muted-foreground text-xs'>
                {anchor ? t('Select an end date') : null}
              </span>
            )}
            <Button
              type='button'
              size='sm'
              variant='ghost'
              className='text-primary text-xs'
              disabled={!startDate || !endDate}
              onClick={() => {
                setAnchor(undefined)
                setDraftStart(
                  toInputValue(dayjs(startDate).startOf('day').toDate())
                )
                setDraftEnd(toInputValue(dayjs(endDate).endOf('day').toDate()))
              }}
            >
              <Clock3 />
              {t('Select whole days')}
            </Button>
          </div>
        </div>
        <DialogFooter className='m-0 flex-row justify-end border-t px-5 py-3'>
          <Button
            type='button'
            variant='outline'
            onClick={() => setOpen(false)}
          >
            {t('Cancel')}
          </Button>
          <Button type='button' disabled={!valid} onClick={applyDraft}>
            {t('Confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
