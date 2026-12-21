/*
Copyright (C) 2023-2026 QuantumNous
*/
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

import {
  findSelection,
  verdict,
  type Row,
  type Change,
  type Search,
  type Run,
  type Hour,
} from './quality'
import { History, ResultBadge } from './results'
import { Sample } from './sample'
import { useResults } from './use-results'

function Checks({ run }: { run: Run }) {
  const { t } = useTranslation()
  const { checks, grade } = useResults()
  return (
    <ul className='divide-y'>
      {Object.entries(checks).map(([key, name]) => {
        const value = grade(run, key)
        const captions: Record<string, string> = {
          pass: t('Passed'),
          fail: t('Failed'),
          marginal: t('Marginal'),
        }
        let result: 'pass' | 'degraded' | 'unknown' = 'unknown'
        if (value === 'pass') result = 'pass'
        if (value === 'fail' || value === 'marginal') result = 'degraded'
        return (
          <li
            className='flex items-center justify-between gap-2 py-1.5 text-xs'
            key={key}
          >
            <span>{name}</span>
            <ResultBadge
              result={result}
              caption={value ? captions[value] : undefined}
            />
          </li>
        )
      })}
    </ul>
  )
}
export function GroupDetails({
  row,
  search,
  change,
}: {
  row: Row
  search: Search
  change: Change
}) {
  const { t } = useTranslation()
  const { labels, percent, stamp, time, summary } = useResults()
  const selected = findSelection(row, search)
  const { hour, run } = selected ?? { hour: row.current, run: undefined }
  const choose = (h: Hour) => change({ run: h.sample?.id, age: h.age }, true)
  const previous = row.hours[row.hours.length - 2 - hour.age]
  const next = row.hours[row.hours.length - hour.age]
  const totals = [
    [t('Pass rate'), percent(row.counts.rate)],
    [labels.pass, row.counts.good],
    [labels.degraded, row.counts.bad],
    [labels.unknown, row.counts.unknown],
  ] as const
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          change(
            {
              group: undefined,
              channel: undefined,
              run: undefined,
              age: undefined,
            },
            true
          )
        }
      }}
    >
      <DialogContent className='min-w-0 grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:max-w-2xl sm:p-6'>
        <DialogTitle className='pr-7 leading-snug wrap-anywhere'>
          {row.name || row.key}
          {row.channel &&
            ` · ${t('Channel')} ${String(row.number).padStart(2, '0')}`}
          {' · '}
          {t('Test details')}
        </DialogTitle>
        <DialogDescription className='sr-only'>
          {t('Last {{hours}} hours', { hours: row.hours.length })}
        </DialogDescription>
        <dl className='bg-muted/50 grid grid-cols-2 gap-2 rounded-md p-3 text-center sm:grid-cols-4'>
          {totals.map(([label, value]) => (
            <div key={label}>
              <dt className='text-muted-foreground text-xs'>{label}</dt>
              <dd className='mt-1 font-semibold tabular-nums'>{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <h3 className='mb-2 font-semibold'>{t('Test history')}</h3>
          <History row={row} active={hour.age} onSelect={choose} />
          <div className='text-muted-foreground flex justify-between text-xs'>
            <span>{stamp(row.hours[0].end - 3600)}</span>
            <span>{stamp(row.current.end)}</span>
          </div>
        </div>
        <div className='flex flex-wrap items-center justify-between gap-2 border-t pt-3'>
          <span className='text-muted-foreground text-xs'>
            {stamp(hour.end - 3600)} – {time(hour.end)}
          </span>
          <div className='flex gap-1'>
            <Button
              disabled={!previous}
              size='icon-sm'
              variant='outline'
              aria-label={t('Previous hour')}
              onClick={() => choose(previous)}
            >
              <ChevronLeft />
            </Button>
            <Button
              disabled={!next}
              size='icon-sm'
              variant='outline'
              aria-label={t('Next hour')}
              onClick={() => choose(next)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
        {!!hour.runs.length && (
          <div className='flex max-h-28 flex-wrap gap-1.5 overflow-y-auto p-1'>
            {hour.runs.map((item) => (
              <button
                type='button'
                key={item.id}
                className={cn(
                  'rounded-md',
                  run === item && 'ring-2 ring-blue-500 ring-offset-1'
                )}
                aria-pressed={run === item}
                aria-label={`${stamp(item.recorded)} · ${labels[verdict(item)]}`}
                onClick={() => change({ run: item.id, age: hour.age }, true)}
              >
                <ResultBadge
                  result={verdict(item)}
                  caption={time(item.recorded)}
                />
              </button>
            ))}
          </div>
        )}
        {run ? (
          <>
            <div className='flex flex-wrap items-center gap-2'>
              <ResultBadge result={verdict(run)} />
              {run.status === 'degraded' && (
                <span className='text-sm'>{summary(run)}</span>
              )}
            </div>
            <div className='grid min-w-0 items-center gap-4 sm:grid-cols-[1.6fr_1fr]'>
              <Sample key={run.id} group={row.key} run={run} />
              <Checks run={run} />
            </div>
          </>
        ) : (
          <div className='space-y-3 py-6 text-center'>
            <p role='status' className='text-muted-foreground'>
              {selected ? t('No tests in this period') : t('No data available')}
            </p>
            {row.latest.sample && (
              <Button
                variant='outline'
                size='sm'
                onClick={() => choose(row.latest)}
              >
                {t('View latest test')}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
