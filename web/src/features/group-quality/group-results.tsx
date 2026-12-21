/*
Copyright (C) 2023-2026 QuantumNous
*/
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import type { Change, Hour, Row, Search } from './quality'
import { GroupLabel, History, ResultBadge } from './results'
import { Sample } from './sample'
import { useResults } from './use-results'

function SortButton({
  field,
  search,
  change,
  title,
}: {
  field: 'rate' | 'bad'
  search: Search
  change: Change
  title: string
}) {
  const reverse = field === 'rate' ? '-rate' : '-bad'
  let sort: Search['sort'] = field
  let Icon = ArrowUpDown
  if (search.sort === field) {
    sort = reverse
    Icon = ArrowDown
  }
  if (search.sort === reverse) {
    sort = undefined
    Icon = ArrowUp
  }
  return (
    <button
      type='button'
      className='inline-flex items-center gap-1 hover:text-blue-500'
      onClick={() => change({ sort })}
    >
      {title}
      <Icon size={13} />
    </button>
  )
}
export function GroupResults({
  rows,
  obscured,
  search,
  change,
}: {
  rows: Row[]
  obscured: boolean
  search: Search
  change: Change
}) {
  const { t } = useTranslation()
  const { percent, stamp, summary } = useResults()
  const list = search.display === 'list'
  const period = t('Last {{hours}} hours', { hours: search.hours ?? 48 })
  const counts = t('Passed / degraded')
  const cols = '@3xl:grid-cols-[minmax(0,1.15fr)_1fr_1.8fr_.65fr_.9fr_.55fr]'
  return (
    <div
      className={cn(
        'grid min-w-0',
        list
          ? 'bg-card divide-y rounded-lg border'
          : 'grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4 @max-[39rem]:max-w-[26rem]'
      )}
    >
      {list && (
        <div
          className={cn(
            'bg-muted/40 text-muted-foreground hidden items-center gap-3 p-4 text-xs font-medium @3xl:grid',
            cols
          )}
        >
          <span>
            {t('Group name')} / {t('Channel')}
          </span>
          <span>{t('Latest result')}</span>
          <span>{period}</span>
          <SortButton
            field='rate'
            title={t('Pass rate')}
            search={search}
            change={change}
          />
          <SortButton
            field='bad'
            title={counts}
            search={search}
            change={change}
          />
        </div>
      )}
      {rows.map((row) => {
        const hour = row.latest
        const sample = hour.sample
        const open = (h: Hour) =>
          change({
            group: row.key,
            channel: row.channel || undefined,
            age: h.age,
            run: h.sample?.id,
          })
        const badge = (
          <div className='max-w-[48%] shrink-0 text-end @3xl:max-w-full'>
            <ResultBadge result={hour.result} />
          </div>
        )
        const label = <GroupLabel group={row} />
        const strip = <History row={row} onSelect={open} />
        const rate = <b className='font-semibold'>{percent(row.counts.rate)}</b>
        const totals = (
          <span>
            {row.counts.good}{' '}
            <span className='text-muted-foreground mx-1'>/</span>{' '}
            <span
              className={cn(
                row.counts.bad > 0 && 'text-rose-600 dark:text-rose-400'
              )}
            >
              {row.counts.bad}
            </span>
          </span>
        )
        const details = (
          <button
            type='button'
            className='inline-flex items-center justify-end text-xs font-medium text-blue-600 hover:underline dark:text-blue-400'
            onClick={() => open(hour)}
          >
            {t('Details')}
            <ChevronRight size={14} />
          </button>
        )
        return (
          <article
            key={JSON.stringify([row.key, row.channel])}
            className={cn(
              'min-w-0 p-3.5 tabular-nums',
              list ? 'text-sm' : 'bg-card self-start rounded-lg border shadow-xs'
            )}
          >
            {list && (
              <div className={cn('hidden items-center gap-3 @3xl:grid', cols)}>
                {label}
                <div>
                  <ResultBadge result={hour.result} />
                  {sample && (
                    <div className='text-muted-foreground mt-1 text-xs'>
                      {stamp(sample.recorded)}
                    </div>
                  )}
                </div>
                {strip}
                {rate}
                {totals}
                {details}
              </div>
            )}
            <div
              className={cn(
                'flex min-w-0 flex-col gap-2.5',
                list && '@3xl:hidden'
              )}
            >
              <div className='flex items-center justify-between gap-2'>
                {label}
                {badge}
              </div>
              {!list && (
                <>
                  <Sample
                    key={sample?.id ?? 'empty'}
                    group={row.key}
                    run={sample}
                    open={() => open(hour)}
                    obscured={obscured}
                  />
                  <div className='flex flex-wrap items-center justify-between gap-1 border-b pb-2.5 text-xs'>
                    <span
                      className={cn(
                        'font-medium',
                        hour.result === 'degraded' &&
                          'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {summary(sample)}
                    </span>
                    {sample && (
                      <time
                        title={stamp(sample.recorded)}
                        className='text-muted-foreground'
                      >
                        {stamp(sample.recorded)}
                      </time>
                    )}
                  </div>
                </>
              )}
              <div className='flex flex-wrap items-center justify-between gap-2 text-xs'>
                <span>
                  <span className='text-muted-foreground'>
                    {t('Pass rate')}{' '}
                  </span>
                  {rate}
                </span>
                <span>
                  <span className='text-muted-foreground'>{counts} </span>
                  {totals}
                </span>
                {details}
              </div>
              <div>
                {strip}
                <span className='text-muted-foreground text-xs'>{period}</span>
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}
