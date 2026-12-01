import { ChevronDown, Plus, TrendingDown, TrendingUp, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetClose,
} from '@/components/ui/sheet'

import type { PricingHistoryMarker } from '../lib/model-history'

export type PriceChange = PricingHistoryMarker & {
  previous?: unknown
  current?: unknown
}

export function usePriceActivity(priceHistory: PriceChange[]) {
  const historyRows = useMemo(() => {
    const legacyFields: Record<string, string> = {
      ModelPrice: 'Per request',
      ModelRatio: 'Input',
      CompletionRatio: 'Output',
      CacheRatio: 'Cache',
      CreateCacheRatio: 'Cache write',
      ImageRatio: 'Image',
      AudioRatio: 'Audio input',
      AudioCompletionRatio: 'Audio output',
    }
    const rows: Array<{
      item: (typeof priceHistory)[number]
      field: string
      previous: unknown
      current: unknown
    }> = []

    for (const item of priceHistory) {
      const previous = item.previous
      const current = item.current
      const previousRecord =
        previous && typeof previous === 'object'
          ? (previous as Record<string, unknown>)
          : null
      const currentRecord =
        current && typeof current === 'object'
          ? (current as Record<string, unknown>)
          : null
      if (!previousRecord && !currentRecord) {
        rows.push({ item, field: item.field, previous, current })
        continue
      }

      const keys = [
        ...new Set([
          ...Object.keys(previousRecord || {}),
          ...Object.keys(currentRecord || {}),
        ]),
      ].filter(
        (key) =>
          legacyFields[key] &&
          String(previousRecord?.[key] ?? '') !==
            String(currentRecord?.[key] ?? '')
      )
      for (const key of keys) {
        rows.push({
          item,
          field: legacyFields[key] || key,
          previous: previousRecord?.[key],
          current: currentRecord?.[key],
        })
      }
    }
    return rows
  }, [priceHistory])

  // `Model` is an internal marker used by the announcement ticker to detect
  // first-time model pricing. It is not itself a billable price dimension.
  const visibleHistoryRows = useMemo(
    () => historyRows.filter((row) => row.field !== 'Model'),
    [historyRows]
  )

  const historyGroups = useMemo(() => {
    const groups: Array<{
      key: string
      timestamp: string
      firstTimestamp: number
      rows: typeof historyRows
    }> = []
    for (const row of visibleHistoryRows) {
      const at = new Date(row.item.at).getTime()
      const group = groups.find(
        (candidate) => Math.abs(candidate.firstTimestamp - at) <= 60 * 60 * 1000
      )
      if (group) {
        group.rows.push(row)
        if (at > new Date(group.timestamp).getTime()) {
          group.timestamp = row.item.at
        }
        if (at < group.firstTimestamp) {
          group.firstTimestamp = at
        }
      } else {
        groups.push({
          key: `event:${row.item.kind}:${row.item.name}:${row.item.at}`,
          timestamp: row.item.at,
          firstTimestamp: at,
          rows: [row],
        })
      }
    }
    return groups.sort(
      (left, right) =>
        new Date(right.timestamp).getTime() - new Date(left.timestamp).getTime()
    )
  }, [visibleHistoryRows])
  return { historyRows, visibleHistoryRows, historyGroups }
}

export function PriceActivitySheet({
  activity,
  onClose,
}: {
  activity: ReturnType<typeof usePriceActivity>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { historyGroups, visibleHistoryRows } = activity
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent
        showCloseButton={false}
        className='w-full gap-0 bg-slate-50 sm:max-w-[620px] dark:bg-slate-950'
      >
        <SheetHeader className='relative pr-12'>
          <SheetTitle>{t('Price activity')}</SheetTitle>
          <SheetDescription>
            {t('Price changes published in the last 30 days')}
          </SheetDescription>
          <SheetClose
            aria-label={t('Close')}
            className='hover:bg-muted absolute top-3 right-3 rounded-md p-2'
          >
            <X className='size-4' />
          </SheetClose>
        </SheetHeader>
        <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#f6f8fb] px-3 pt-2 pb-4 sm:px-4 sm:pt-3 sm:pb-5 dark:bg-slate-950'>
          {visibleHistoryRows.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {t('No price changes recorded yet')}
            </p>
          ) : (
            <div className='space-y-3'>
              {historyGroups.map(({ key, timestamp, rows }) => {
                const getState = (
                  previous: unknown,
                  current: unknown
                ): 'new' | 'increased' | 'decreased' => {
                  const hasPrevious =
                    previous !== undefined &&
                    previous !== null &&
                    previous !== ''
                  if (!hasPrevious) {
                    return 'new'
                  }
                  const previousNumber = Number(previous)
                  const currentNumber = Number(current)
                  if (
                    !Number.isFinite(previousNumber) ||
                    !Number.isFinite(currentNumber)
                  ) {
                    return 'new'
                  }
                  if (currentNumber > previousNumber) {
                    return 'increased'
                  }
                  if (currentNumber < previousNumber) {
                    return 'decreased'
                  }
                  return 'new'
                }
                const time = new Date(timestamp)
                const pad = (value: number) => String(value).padStart(2, '0')
                const formattedTime = `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())} ${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`
                const counts = {
                  increased: 0,
                  decreased: 0,
                  new: 0,
                }
                for (const row of rows) {
                  counts[getState(row.previous, row.current)] += 1
                }

                return (
                  <details
                    key={key}
                    open={expanded[key] ?? key === historyGroups[0]?.key}
                    onToggle={(event) => {
                      const isOpen = event.currentTarget.open
                      setExpanded((current) =>
                        current[key] === isOpen
                          ? current
                          : { ...current, [key]: isOpen }
                      )
                    }}
                    className='group overflow-hidden rounded-md border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900/80'
                  >
                    <summary className='grid min-h-12 cursor-pointer list-none grid-cols-[132px_minmax(0,1fr)_16px] items-center gap-3 px-4 py-3 text-xs font-medium text-slate-700 select-none marker:content-none sm:grid-cols-[145px_minmax(0,1fr)_16px] dark:text-slate-200 [&::-webkit-details-marker]:hidden'>
                      <span className='font-mono'>{formattedTime}</span>
                      <span className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 self-center font-sans'>
                        {counts.increased > 0 ? (
                          <span className='flex items-center gap-1 text-red-500'>
                            <TrendingUp className='size-3.5' />
                            {counts.increased}
                            {t('Increased')}
                          </span>
                        ) : null}
                        {counts.decreased > 0 ? (
                          <span className='flex items-center gap-1 text-emerald-500'>
                            <TrendingDown className='size-3.5' />
                            {counts.decreased}
                            {t('Decreased')}
                          </span>
                        ) : null}
                        {counts.new > 0 ? (
                          <span className='flex items-center gap-1 text-sky-500'>
                            <Plus className='size-3.5' />
                            {counts.new}
                            {t('New')}
                          </span>
                        ) : null}
                      </span>
                      <ChevronDown className='size-4 text-slate-500 transition-transform duration-200 group-open:rotate-180' />
                    </summary>
                    <div className='mx-3 mb-3 max-h-[360px] overflow-x-hidden overflow-y-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'>
                      <table className='w-full table-fixed text-left text-xs'>
                        <thead className='sticky top-0 z-10 bg-slate-50 text-slate-700 dark:bg-slate-900 dark:text-slate-200'>
                          <tr className='border-b border-slate-200 dark:border-slate-800'>
                            <th className='w-[32%] px-3 py-2.5 font-semibold'>
                              {t('Object')}
                            </th>
                            <th className='w-[18%] px-3 py-2.5 font-semibold'>
                              {t('Item')}
                            </th>
                            <th className='w-[18%] px-3 py-2.5 font-semibold'>
                              {t('Direction')}
                            </th>
                            <th className='w-[32%] px-3 py-2.5 font-semibold'>
                              {t('Change')}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => {
                            const state = getState(row.previous, row.current)
                            let direction = t('New')
                            let directionIcon = (
                              <Plus className='size-4 shrink-0 text-sky-500' />
                            )
                            let directionColor = 'text-sky-500'
                            if (state === 'new') {
                              direction = t('New')
                            } else if (state === 'increased') {
                              direction = t('Increased')
                              directionIcon = (
                                <TrendingUp className='size-4 shrink-0 text-red-500' />
                              )
                              directionColor = 'text-red-500'
                            } else if (state === 'decreased') {
                              direction = t('Decreased')
                              directionIcon = (
                                <TrendingDown className='size-4 shrink-0 text-emerald-500' />
                              )
                              directionColor = 'text-emerald-500'
                            }
                            const formatNumber = (value: number) =>
                              String(
                                Math.round((value + Number.EPSILON) * 10000) /
                                  10000
                              )
                            const formatValue = (value: unknown) => {
                              if (
                                value === undefined ||
                                value === null ||
                                value === ''
                              ) {
                                return '—'
                              }
                              const number = Number(value)
                              if (!Number.isFinite(number)) {
                                return String(value)
                              }
                              const formatted = formatNumber(number)
                              if (row.item.kind === 'group') {
                                return formatted
                              }
                              if (row.field === 'Per request') {
                                return `$${formatted} / ${t('Request')}`
                              }
                              if (row.field === 'Image') {
                                return `$${formatted}`
                              }
                              return `$${formatted} / 1M`
                            }
                            return (
                              <tr
                                key={`${row.item.at}-${row.item.kind}-${row.item.name}-${row.field}`}
                                className='border-b border-slate-200 last:border-0 dark:border-slate-800'
                              >
                                <td
                                  className='truncate px-3 py-2.5 font-mono text-slate-700 dark:text-slate-200'
                                  title={row.item.name}
                                >
                                  {row.item.name}
                                </td>
                                <td className='px-3 py-2.5 text-slate-600 dark:text-slate-300'>
                                  {row.item.kind === 'group'
                                    ? t('Group ratio')
                                    : t(row.field)}
                                </td>
                                <td className={`px-3 py-2.5 ${directionColor}`}>
                                  <span className='flex items-center gap-1'>
                                    {directionIcon}
                                    {direction}
                                  </span>
                                </td>
                                <td className='px-3 py-2.5 font-mono break-words whitespace-normal text-slate-700 dark:text-slate-200'>
                                  {state === 'new' ? (
                                    formatValue(row.current)
                                  ) : (
                                    <>
                                      {formatValue(row.previous)}{' '}
                                      <span className='px-1 text-slate-400'>
                                        →
                                      </span>{' '}
                                      {formatValue(row.current)}
                                    </>
                                  )}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </details>
                )
              })}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
