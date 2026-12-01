import { ChevronDown, Layers } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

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
      className='border-border bg-muted inline-flex h-9 shrink-0 items-center gap-0.5 rounded-md border p-0.5'
      role='group'
      aria-label={label}
    >
      {items.map(([key, name]) => (
        <button
          key={key}
          type='button'
          aria-pressed={value === key}
          onClick={() => change(key)}
          className='text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground h-full rounded-sm px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors aria-pressed:shadow-sm'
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
    <div className='relative'>
      <button
        type='button'
        aria-haspopup='listbox'
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          setQuery('')
        }}
        className='inline-flex h-9 max-w-full min-w-0 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm transition-colors hover:border-slate-400 hover:bg-slate-50'
      >
        <span className='text-slate-600'>{t('Group')}:</span>
        <strong className='max-w-[min(55vw,260px)] truncate'>
          {current?.name || t('All Groups')}
        </strong>
        {current && Number.isFinite(current.ratio) && (
          <span className='shrink-0 rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700'>
            ×{current.ratio.toFixed(2)}
          </span>
        )}
        <ChevronDown className='size-3.5 shrink-0 text-[#626d7b]' />
      </button>
      {open && (
        <div
          role='listbox'
          className='absolute top-[calc(100%+6px)] left-0 z-40 w-[min(500px,calc(100vw-32px))] rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl'
        >
          <div className='flex items-center gap-2 border-b border-slate-200 pb-2.5'>
            <input
              aria-label={t('Search groups...')}
              placeholder={t('Search groups...')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className='h-9 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-sm outline-none focus:border-slate-500 focus:bg-white focus:ring-2 focus:ring-slate-200'
            />
            <span className='shrink-0 font-mono text-xs text-slate-600'>
              {visibleGroups.length}
            </span>
          </div>
          <div className='mt-2 grid max-h-[280px] gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2'>
            {!query.trim() && (
              <button
                type='button'
                aria-pressed={group === 'all'}
                className='col-span-full flex items-center gap-2 rounded-md border border-slate-200 px-2.5 py-2.5 text-left text-sm aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white'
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
              <p className='col-span-full py-6 text-center text-sm text-slate-600'>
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
                className={`flex min-w-0 items-center justify-between gap-2 rounded-lg border px-2.5 py-2.5 text-left ${group === item.key ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}`}
              >
                <Layers
                  size={15}
                  className='shrink-0 text-[#94a3b8]'
                  aria-hidden
                />
                <span className='min-w-0 flex-1'>
                  <strong className='block truncate text-sm'>
                    {item.name}
                  </strong>
                  <small className='block truncate font-mono text-xs opacity-70'>
                    {item.key}
                  </small>
                </span>
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${group === item.key ? 'border-slate-500 bg-slate-700 text-white' : 'border-slate-300 bg-slate-100 text-slate-700'}`}
                >
                  ×{item.ratio.toFixed(2)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
