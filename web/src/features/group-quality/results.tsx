/*
Copyright (C) 2023-2026 QuantumNous
*/
import {
  CheckCircle2,
  CircleDashed,
  Layers,
  Minus,
  TriangleAlert,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import type { Hour, Row, Result } from './quality'
import { useResults, useResultLabels } from './use-results'

const bar = {
  pass: 'bg-emerald-500',
  degraded: 'bg-rose-500',
  unknown: 'bg-amber-400',
  idle: 'bg-slate-200 dark:bg-slate-700',
}
const pill = {
  pass: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-400/10 dark:text-emerald-300',
  degraded: 'text-rose-700 bg-rose-50 dark:bg-rose-400/10 dark:text-rose-300',
  unknown:
    'text-amber-800 bg-amber-50 dark:bg-amber-400/10 dark:text-amber-300',
  idle: 'text-muted-foreground bg-muted',
}
const symbols = {
  pass: CheckCircle2,
  degraded: TriangleAlert,
  unknown: CircleDashed,
  idle: Minus,
}
export function ResultBadge({
  result,
  caption,
}: {
  result: Result
  caption?: string
}) {
  const labels = useResultLabels()
  const Icon = symbols[result]
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-[5px] px-2 py-1 text-xs font-medium wrap-anywhere',
        pill[result]
      )}
    >
      <Icon className='size-3.5 shrink-0' />
      {caption ?? labels[result]}
    </span>
  )
}
export function GroupLabel({ group }: { group: Row }) {
  const { t } = useTranslation()
  const tones = [
    'bg-blue-500/10 text-blue-600 dark:text-blue-300',
    'bg-violet-500/10 text-violet-600 dark:text-violet-300',
    'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
    'bg-orange-500/10 text-orange-700 dark:text-orange-300',
    'bg-pink-500/10 text-pink-600 dark:text-pink-300',
  ]
  const hash = [...group.key].reduce(
    (n, c) => (n * 31 + c.charCodeAt(0)) >>> 0,
    0
  )
  return (
    <div className='flex min-w-0 items-center gap-2.5'>
      <span
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-md',
          tones[hash % tones.length]
        )}
      >
        <Layers size={18} />
      </span>
      <div className='min-w-0'>
        <div className='text-sm font-semibold wrap-anywhere'>
          {group.name || group.key}
        </div>
        <div className='text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-xs'>
          {group.channel && (
            <span className='font-medium text-blue-700 dark:text-blue-300'>
              {t('Channel')} {String(group.number).padStart(2, '0')}
            </span>
          )}
          <span>
            {t('Models')} · {group.models}
          </span>
        </div>
      </div>
    </div>
  )
}
export function History({
  row,
  active,
  onSelect,
}: {
  row: Row
  active?: number
  onSelect: (h: Hour) => void
}) {
  const { labels, time, stamp } = useResults()
  const { t } = useTranslation()
  return (
    <div className='min-w-0'>
      <div
        className='flex items-center'
        role='group'
        aria-label={`${row.name} · ${t('Channel')} ${row.number} · ${t('Test history')}`}
      >
        {row.hours.map((hour) => {
          const title = `${stamp(hour.end - 3600)} – ${time(hour.end)} · ${labels[hour.result]} · ${hour.runs.length}`
          return (
            <button
              key={hour.age}
              title={title}
              aria-label={title}
              type='button'
              aria-current={active === hour.age ? true : undefined}
              tabIndex={hour.age === (active ?? 0) ? 0 : -1}
              onClick={() => onSelect(hour)}
              onKeyDown={(e) => {
                const cells = e.currentTarget.parentElement?.children
                const index = row.hours.length - 1 - hour.age
                const positions: Record<string, number> = {
                  ArrowLeft: index - 1,
                  ArrowRight: index + 1,
                  Home: 0,
                  End: row.hours.length - 1,
                }
                if (!Object.hasOwn(positions, e.key)) return
                e.preventDefault()
                const next = cells?.item(positions[e.key])
                if (next instanceof HTMLElement) next.focus()
              }}
              className='group flex h-7 min-w-0 flex-1 items-center justify-center px-px'
            >
              <span
                className={cn(
                  'h-4 w-full rounded-[2px] group-hover:h-6 group-focus-visible:h-6',
                  bar[hour.result],
                  active === hour.age &&
                    'ring-foreground h-5 ring-2 ring-offset-1'
                )}
              />
            </button>
          )
        })}
      </div>
    </div>
  )
}
export function Legend() {
  const labels = useResultLabels()
  return (
    <div className='text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs'>
      {(Object.keys(labels) as Result[]).map((key) => (
        <span className='flex items-center gap-1.5' key={key}>
          <i className={cn('size-2 rounded-[2px]', bar[key])} />
          {labels[key]}
        </span>
      ))}
    </div>
  )
}
