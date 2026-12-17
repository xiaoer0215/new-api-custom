import { ChevronDown, Layers } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

export function Segments({
  label,
  value,
  items,
  change,
}: {
  label: string
  value: string
  items: [string, string][]
  change: (value: string) => void
}) {
  return (
    <div
      className='border-border bg-muted/70 inline-flex min-h-9 max-w-full flex-wrap items-center gap-0.5 rounded-md border p-0.5'
      role='group'
      aria-label={label}
    >
      {items.map(([key, name]) => (
        <button
          key={key}
          type='button'
          aria-pressed={value === key}
          onClick={() => change(key)}
          className='text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-primary min-h-7 rounded-sm px-2 text-[13px] font-medium whitespace-nowrap transition-colors aria-pressed:shadow-sm sm:px-2.5'
        >
          {name}
        </button>
      ))}
    </div>
  )
}

export function GroupPicker({
  groups,
  group,
  selectGroup,
}: {
  groups: { key: string; name: string; ratio: number }[]
  group: string
  selectGroup: (key: string) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const current = groups.find((item) => item.key === group)
  const visibleGroups = groups.filter((item) =>
    `${item.name} ${item.key}`
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setQuery('')
        setOpen(next)
      }}
    >
      <PopoverTrigger className='bg-card text-foreground hover:border-primary/40 focus-visible:ring-ring inline-flex h-9 max-w-full min-w-0 items-center gap-2 rounded-md border px-3 text-[13px] transition-colors focus-visible:ring-2'>
        <span className='text-muted-foreground shrink-0'>{t('Group')}:</span>
        <strong className='max-w-[14rem] truncate font-medium'>
          {current?.name || t('All Groups')}
        </strong>
        {current && Number.isFinite(current.ratio) && (
          <span className='bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums'>
            ×{current.ratio.toFixed(2)}
          </span>
        )}
        <ChevronDown className='text-muted-foreground size-3.5 shrink-0' />
      </PopoverTrigger>
      <PopoverContent
        align='start'
        sideOffset={6}
        collisionPadding={12}
        aria-label={t('Group')}
        className='max-h-[var(--available-height)] w-[min(460px,calc(100vw-24px))] overflow-hidden p-3'
      >
        <div className='flex items-center gap-2'>
          <input
            aria-label={t('Search groups...')}
            placeholder={t('Search groups...')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className='border-border bg-muted/50 focus:border-primary/50 focus:bg-card focus:ring-ring/20 h-9 min-w-0 flex-1 rounded-md border px-2.5 text-sm outline-none focus:ring-2'
          />
          <span className='text-muted-foreground shrink-0 font-mono text-xs'>
            {visibleGroups.length}
          </span>
        </div>
        <div className='grid max-h-[min(48dvh,320px)] min-h-0 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2'>
          {!query.trim() && (
            <button
              type='button'
              aria-pressed={group === 'all'}
              className='hover:bg-muted aria-pressed:border-primary/20 aria-pressed:bg-primary/8 aria-pressed:text-primary col-span-full flex items-center gap-2 rounded-md border border-transparent px-2.5 py-2 text-left text-sm'
              onClick={() => {
                selectGroup('all')
                setOpen(false)
              }}
            >
              <Layers size={14} aria-hidden />
              {t('All Groups')}
            </button>
          )}
          {visibleGroups.length === 0 && (
            <p className='text-muted-foreground col-span-full py-6 text-center text-sm'>
              {t('No matching groups')}
            </p>
          )}
          {visibleGroups.map((item) => (
            <button
              type='button'
              key={item.key}
              aria-pressed={group === item.key}
              onClick={() => {
                selectGroup(item.key)
                setOpen(false)
              }}
              className='hover:bg-muted aria-pressed:border-primary/20 aria-pressed:bg-primary/8 aria-pressed:text-primary flex min-w-0 items-center justify-between gap-2 rounded-md border border-transparent px-2.5 py-2 text-left'
            >
              <Layers
                size={15}
                className='text-muted-foreground shrink-0'
                aria-hidden
              />
              <span className='min-w-0 flex-1'>
                <strong className='block truncate text-sm font-medium'>
                  {item.name}
                </strong>
                <small className='block truncate font-mono text-xs opacity-70'>
                  {item.key}
                </small>
              </span>
              <span className='bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums'>
                ×{item.ratio.toFixed(2)}
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
