import {
  ChevronLeft,
  ChevronRight,
  ListFilter,
  Search,
  ShieldCheck,
  UnlockKeyhole,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'

import type { RiskBan, RiskData, RiskEvent } from './api'

const reasons = {
  blocklist: 'IP blocklist',
  country: 'Blocked countries and regions',
  attempts: 'Login attempt limit',
  failures: 'Login failure limit',
  account: 'Account failure limit',
  credentials: 'Invalid credentials',
} as const
const actions = {
  observed: ['Observed', 'text-amber-800 bg-amber-500/10 dark:text-amber-300'],
  blocked: ['Blocked', 'text-red-700 bg-red-500/10 dark:text-red-300'],
  banned: ['Temporary ban', 'text-red-700 bg-red-500/10 dark:text-red-300'],
  released: [
    'Ban lifted',
    'text-emerald-700 bg-emerald-500/10 dark:text-emerald-300',
  ],
  failed: ['Login failed', 'bg-muted text-muted-foreground'],
} as const

export function RecordTime({ value }: { value: number }) {
  const { i18n } = useTranslation()
  const date = new Date(value * 1000)
  return (
    <time
      dateTime={date.toISOString()}
      className='whitespace-nowrap tabular-nums'
    >
      {date.toLocaleString(toIntlLocale(i18n.language), {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })}
    </time>
  )
}

function EventRow({ row }: { row: RiskEvent }) {
  const { t } = useTranslation()
  const [label, tone] = actions[row.action] ?? [row.action, 'bg-muted']
  return (
    <TableRow>
      <TableCell>
        <RecordTime value={row.at} />
      </TableCell>
      <TableCell>
        <span className='font-mono text-xs'>{row.ip || row.target || '—'}</span>
        {row.country && (
          <span className='text-muted-foreground ms-2'>{row.country}</span>
        )}
      </TableCell>
      <TableCell className='max-w-64 min-w-40 wrap-anywhere whitespace-normal'>
        {row.host || '—'}
      </TableCell>
      <TableCell>
        {t(reasons[row.reason] ?? row.reason)}
        {row.target && row.target !== row.ip && row.ip && (
          <div className='text-muted-foreground text-xs'>{row.target}</div>
        )}
      </TableCell>
      <TableCell>
        <span
          className={`inline-flex rounded-sm px-2 py-1 text-xs font-medium ${tone}`}
        >
          {t(label)}
        </span>
      </TableCell>
    </TableRow>
  )
}

type Props = {
  runtime: RiskData['runtime']
  view: 'recent' | 'bans' | 'events'
  onRelease?: (id: string) => void
  pending?: boolean
  showAll?: () => void
}
export function Records(props: Props) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<RiskBan>()
  const recent = props.view === 'recent'
  const isBans = props.view === 'bans'
  const title = isBans ? t('Active bans') : t('Risk events')
  const empty = isBans ? t('No active bans') : t('No risk events')
  const source = isBans ? props.runtime.bans : props.runtime.events
  const query = search.trim().toLowerCase()
  const rows = query
    ? source.filter((row) =>
        [
          row.target,
          t(reasons[row.reason] ?? row.reason),
          ...('ip' in row ? [row.ip, row.host, row.country] : []),
        ].some((value) => value.toLowerCase().includes(query))
      )
    : source
  const size = recent ? 5 : 15
  const pages = Math.ceil(rows.length / size)
  const page = Math.min(index, Math.max(0, pages - 1))
  const headings = isBans
    ? [
        t('Restrictions'),
        t('Reason'),
        t('Created at'),
        t('Expires at'),
        ...(props.onRelease ? [t('Actions')] : []),
      ]
    : [t('Event time'), t('IP address'), t('Domain'), t('Reason'), t('Status')]
  return (
    <section className='bg-card min-w-0 overflow-hidden rounded-lg border'>
      <div className='flex flex-wrap items-center justify-between gap-3 p-4'>
        <div>
          <h2 className='text-sm font-semibold'>
            {recent ? t('Recent risk events') : title}
          </h2>
          {!recent && !isBans && (
            <p className='text-muted-foreground mt-1 text-xs'>
              {t('Latest 500 events on this instance')}
            </p>
          )}
        </div>
        {recent ? (
          <Button variant='ghost' size='sm' onClick={props.showAll}>
            {t('View all')}
            <ChevronRight />
          </Button>
        ) : (
          <div className='relative w-full sm:w-72'>
            <Search
              aria-hidden
              className='text-muted-foreground pointer-events-none absolute start-2.5 top-2 size-4'
            />
            <Input
              type='search'
              className='ps-8'
              value={search}
              placeholder={t('Search IP, domain or account ID')}
              aria-label={t('Search IP, domain or account ID')}
              onChange={(e) => {
                setIndex(0)
                setSearch(e.target.value)
              }}
            />
          </div>
        )}
      </div>
      {rows.length ? (
        <Table>
          <TableHeader className='bg-muted/50 border-y'>
            <TableRow>
              {headings.map((label) => (
                <TableHead className='px-4' key={label}>
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className='[&_td]:px-4 [&_td]:py-3'>
            {rows.slice(page * size, (page + 1) * size).map((row) =>
              'at' in row ? (
                <EventRow key={row.id} row={row} />
              ) : (
                <TableRow key={row.id}>
                  <TableCell>
                    <span className='font-mono text-xs'>{row.target}</span>
                    <p className='text-muted-foreground text-xs'>
                      {row.kind === 'account' ? t('Account') : t('IP address')}
                    </p>
                  </TableCell>
                  <TableCell>{t(reasons[row.reason] ?? row.reason)}</TableCell>
                  <TableCell>
                    <RecordTime value={row.created_at} />
                  </TableCell>
                  <TableCell>
                    <RecordTime value={row.expires_at} />
                  </TableCell>
                  {props.onRelease && (
                    <TableCell>
                      <Button
                        size='sm'
                        variant='outline'
                        disabled={props.pending}
                        onClick={() => setSelected(row)}
                      >
                        <UnlockKeyhole />
                        {t('Release ban')}
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              )
            )}
          </TableBody>
        </Table>
      ) : (
        <div className='text-muted-foreground flex min-h-28 flex-col items-center justify-center gap-2 border-t p-5 text-sm'>
          {query ? (
            <ListFilter className='size-6' />
          ) : (
            <ShieldCheck className='size-6' />
          )}
          {query ? t('No matching records') : empty}
        </div>
      )}
      {!recent && pages > 1 && (
        <div className='flex items-center justify-end gap-3 border-t p-3 text-xs tabular-nums'>
          <Button
            size='icon-sm'
            variant='outline'
            aria-label={t('Previous page')}
            disabled={!page}
            onClick={() => setIndex(page - 1)}
          >
            <ChevronLeft />
          </Button>
          {page + 1} / {pages}
          <Button
            size='icon-sm'
            variant='outline'
            aria-label={t('Next page')}
            disabled={page + 1 >= pages}
            onClick={() => setIndex(page + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(undefined)
        }}
        title={t('Release this restriction?')}
        desc={selected?.target ?? ''}
        confirmText={t('Release ban')}
        isLoading={props.pending}
        handleConfirm={() => {
          if (selected) props.onRelease?.(selected.id)
          setSelected(undefined)
        }}
      />
    </section>
  )
}
