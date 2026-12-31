import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  Layers3,
  ListFilter,
  X,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useMediaQuery } from '@/hooks/use-media-query'
import { cn } from '@/lib/utils'

import type { ChannelSample, Entry } from './api'
import { Segments } from './controls'
import { CallEvidence, ChannelDiagnostics } from './diagnostics'
import { useMarginFormat } from './format'
import {
  type Amounts,
  columns,
  costSource,
  type Dimension,
  dimensionOf,
  dimensions,
  groupRecords,
  type RecordGroup,
  type Report,
  scale,
  summarize,
  summarizeGroup,
} from './ledger'
import type { ChangeSearch, MarginSearch } from './search'

import './details.css'

type Props = { data: Report; search: MarginSearch; change: ChangeSearch }
const pageSize = 20

function groupName(row: RecordGroup, dimension: Dimension) {
  if (dimension === 'user') return `ID ${row.key}`
  if (dimension === 'channel') return row.rows[0].channel_name || `#${row.key}`
  return row.key || '—'
}

function tone(margin: number | null) {
  if (margin === null) return 'text-muted-foreground'
  return margin < 0 ? 'text-[var(--negative)]' : 'text-[var(--positive)]'
}

function SourceBadge({ source }: { source: ReturnType<typeof costSource> }) {
  const { t } = useTranslation()
  const labels = {
    batch: t('Batch cost'),
    bill: t('Itemized bill'),
    delta: t('Usage delta'),
    estimate: t('Price estimate'),
    unknown: t('Pending reconciliation'),
  }
  const colors = {
    batch: 'text-[var(--violet)]',
    bill: 'text-[var(--blue)]',
    delta: 'text-[var(--positive)]',
    estimate: 'text-[var(--gold)]',
    unknown: 'text-muted-foreground',
  }
  return (
    <Badge className={cn('tint border-0 px-2', colors[source])}>
      {labels[source]}
    </Badge>
  )
}

function CommissionBadge({ row }: { row: RecordGroup }) {
  const { t } = useTranslation()
  if (row.commission === null) return null
  if (row.commission) {
    return (
      <Badge className='tint border-0 text-[var(--violet)]'>
        {t('With commission')}
      </Badge>
    )
  }
  return (
    <Badge className='tint text-muted-foreground border-0'>
      {t('No commission')}
    </Badge>
  )
}

function PendingCallsBadge({ row }: { row: RecordGroup }) {
  const { t } = useTranslation()
  const { locale } = useMarginFormat()
  if (row.knownCalls >= row.count) return null
  return (
    <span className='text-xs text-[var(--gold)]'>
      {t('{{ready}} reconciled · {{pending}} pending', {
        ready: row.knownCalls.toLocaleString(locale),
        pending: (row.count - row.knownCalls).toLocaleString(locale),
      })}
    </span>
  )
}

function SummaryLine({ stats }: { stats: Amounts }) {
  const { t } = useTranslation()
  const { money } = useMarginFormat()
  const amounts = [
    [t('User spend'), stats.price, ''],
    [t('Upstream cost'), stats.cost, ''],
    [t('Affiliate allocation'), stats.commission, 'text-[var(--violet)]'],
    [t('Margin after affiliate allocation'), stats.margin, tone(stats.margin)],
  ] as const
  return (
    <dl className='margin-money-grid grid grid-cols-2 items-end gap-x-2 gap-y-3 min-[720px]:grid-cols-4'>
      {amounts.map(([label, amount, color]) => (
        <div
          key={label}
          className='min-w-0 text-right first:text-left max-[720px]:odd:text-left'
        >
          <dt className='text-muted-foreground mb-1 text-xs'>{label}</dt>
          <dd className={cn('text-base font-semibold tracking-tight', color)}>
            {money(amount)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Pagination(props: {
  page: number
  count: number
  select: (page: number) => void
}) {
  const { t } = useTranslation()
  const lastPage = Math.ceil(props.count / pageSize)
  if (lastPage <= 1) return null
  return (
    <div className='text-muted-foreground flex items-center justify-end gap-3 border-t px-3 py-2 text-xs'>
      <Button
        variant='ghost'
        size='icon-sm'
        aria-label={t('Previous page')}
        disabled={props.page === 1}
        onClick={() => props.select(props.page - 1)}
      >
        <ChevronLeft />
      </Button>
      <span aria-live='polite'>
        {props.page} / {lastPage}
      </span>
      <Button
        variant='ghost'
        size='icon-sm'
        aria-label={t('Next page')}
        disabled={props.page === lastPage}
        onClick={() => props.select(props.page + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  )
}

function CallList(props: {
  calls: Entry[]
  active: Entry
  pick: (id: number) => void
}) {
  const { t } = useTranslation()
  const { money, date, locale } = useMarginFormat()
  const [page, setPage] = useState(
    () => 1 + Math.floor(props.calls.indexOf(props.active) / pageSize)
  )
  const current = Math.min(page, Math.ceil(props.calls.length / pageSize))
  const list = useRef<HTMLElement>(null)
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai',
    timeStyle: 'medium',
    hour12: false,
  })
  return (
    <section ref={list} className='mt-4 border-t pt-4'>
      <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
        <h3 className='text-sm font-semibold'>
          {t('Call records')}{' '}
          <span className='text-muted-foreground text-xs font-normal'>
            {props.calls.length.toLocaleString(locale)}
          </span>
        </h3>
        <span className='text-muted-foreground text-xs'>
          {t('Select a call to view its allocation.')}
        </span>
      </div>
      <div
        className='flex flex-col gap-1'
        role='group'
        aria-label={t('Call records')}
      >
        {props.calls
          .slice((current - 1) * pageSize, current * pageSize)
          .map((call) => (
            <button
              key={call.id}
              type='button'
              className='margin-event text-[13px]'
              aria-pressed={call.id === props.active.id}
              onClick={() => props.pick(call.id)}
            >
              <span>
                {date(call.created_at)}
                <span className='text-muted-foreground block text-xs'>
                  {time.format(call.created_at * 1000)}
                </span>
              </span>
              <span className='min-w-0'>
                <span className='block truncate font-medium'>{call.model}</span>
                <span className='text-muted-foreground block truncate text-xs'>
                  ID {call.user_id} · #{call.id}
                </span>
              </span>
              <span className='min-w-0 text-right'>
                <b>{money(call.price)}</b>
                <span className='block text-xs text-[var(--violet)]'>
                  {t('Allocated this call')} {money(call.commission)}
                </span>
              </span>
            </button>
          ))}
      </div>
      <Pagination
        page={current}
        count={props.calls.length}
        select={(p) => {
          setPage(p)
          list.current?.scrollIntoView({ block: 'start' })
        }}
      />
    </section>
  )
}

function Allocation({
  active,
  sample,
}: {
  active: Entry
  sample?: ChannelSample
}) {
  const { t } = useTranslation()
  const { money, percent, locale } = useMarginFormat()
  const stats = summarize([active])
  const labels = {
    first: t('First top-up'),
    repeat: t('Repeat top-up'),
    direct: t('No commission'),
  }
  const rate = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 4,
  })
  return (
    <>
      <section className='mb-5' aria-live='polite'>
        <div className='mb-2.5 flex flex-wrap items-center justify-between gap-2'>
          <h3 className='font-semibold'>
            {t('Call details')}{' '}
            <span className='text-muted-foreground ml-1 text-xs font-normal'>
              #{active.id}
            </span>
          </h3>
          <SourceBadge source={costSource(active)} />
        </div>
        <div className='text-muted-foreground mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs'>
          <span>ID {active.user_id}</span> ·{' '}
          <span>{active.channel_name || `#${active.channel_id}`}</span> ·{' '}
          <span>{active.model}</span>
        </div>
        <div className='bg-muted/40 rounded-md border p-3.5'>
          <SummaryLine stats={stats} />
        </div>
        <CallEvidence active={active} sample={sample} />
        {active.cost_batch && (
          <p className='bg-muted mt-2 rounded-md p-3 text-[13px]'>
            {t(
              'Batched upstream cost: {{cost}} across {{calls}} calls. This total is not split between individual calls.',
              {
                cost: money(active.cost_batch.cost),
                calls: active.cost_batch.calls.toLocaleString(locale),
              }
            )}
            {active.cost_batch.cross_channel && (
              <span className='mt-1 block'>
                {t(
                  'This batch spans multiple channels. The amount cannot be assigned to any one channel.'
                )}
              </span>
            )}
          </p>
        )}
      </section>
      <section className='margin-portions rounded-md border px-3 py-3.5 sm:px-4'>
        <div className='mb-1 flex flex-wrap items-center gap-2'>
          <Layers3 size={17} className='text-[var(--violet)]' aria-hidden />
          <h3 className='font-semibold'>{t('Top-up allocation')}</h3>
          {active.portions.length > 1 && (
            <Badge className='tint ml-auto border-0 text-[var(--violet)]'>
              {t('Multiple batches')}
            </Badge>
          )}
        </div>
        <div className='divide-y'>
          {active.portions.map((part) => (
            <div key={part.batch} className='py-3 text-[13px]'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <b className='flex items-center gap-2'>
                  <span
                    className='size-2 rounded-xs bg-slate-400 data-[kind=first]:bg-[var(--purple-bar)] data-[kind=repeat]:bg-[#387ce6]'
                    data-kind={part.kind}
                  />
                  {labels[part.kind]}
                </b>
                <span className='text-muted-foreground text-xs'>
                  {part.batch} ·{' '}
                  {part.remaining
                    ? `${t('Remaining')} ${money(part.remaining)}`
                    : t('Used up')}
                </span>
              </div>
              <div className='mt-1.5 flex flex-wrap items-center justify-between gap-1'>
                <span>
                  {t('Used this call')} {money(part.amount)}
                  {active.commission !== null &&
                    part.amount > 0 &&
                    ` × ${rate.format(part.commission / part.amount)}`}
                </span>
                <strong className='text-[var(--violet)]'>
                  {money(active.commission === null ? null : part.commission)}
                </strong>
              </div>
            </div>
          ))}
        </div>
        <div className='flex flex-wrap items-center justify-between gap-2 border-t pt-3'>
          <span className='text-[13px]'>{t('Allocated this call')}</span>
          <b className='text-base text-[var(--violet)]'>
            {active.commission === null
              ? t('Pending reconciliation')
              : money(active.commission)}
          </b>
        </div>
      </section>
      {active.commission !== null && (
        <p className='text-muted-foreground my-3 text-xs'>
          {active.commission
            ? t(
                'Credits are used in top-up order. The platform covers the commission.'
              )
            : t('This call used credits without a referral commission.')}
        </p>
      )}
      {stats.combined === null ? (
        <p className='bg-muted mt-3 rounded-md p-3 text-[13px]'>
          {t('Combined cost and margin are pending reconciliation.')}
        </p>
      ) : (
        <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-3 py-2 text-[13px]'>
          <span>
            {t('Combined cost')}{' '}
            <b className='text-foreground'>{money(stats.combined)}</b>
          </span>
          <span>
            {t('Margin rate')}{' '}
            <b className={tone(stats.margin)}>{percent(stats.rate)}</b>
          </span>
        </div>
      )}
      {active.commission === 0 && (
        <p className='text-muted-foreground mt-1 text-xs'>
          {t('No commission')}
        </p>
      )}
    </>
  )
}

function DetailSheet(props: Props & { row: RecordGroup; active: Entry }) {
  const { t } = useTranslation()
  const { money, date, locale } = useMarginFormat()
  const { row, active, change, search, data } = props
  const body = useRef<HTMLDivElement>(null)
  const daily = search.basis === 'daily' || (!search.basis && data.span.full)
  let label = t('Monthly margin equivalent')
  if (daily) label = t('Daily margin')
  else if (data.span.full) label = t('Monthly margin')
  const marginAmount =
    row.margin !== null
      ? scale(row.margin, data.span, daily, data.partial)
      : row.totals.margin
  if (row.margin === null && row.totals.margin !== null) {
    label = t('Margin after affiliate allocation')
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) change({ panel: undefined, call: undefined }, true)
      }}
    >
      <SheetContent className='margin-detail-sheet w-full gap-0 tabular-nums sm:max-w-[540px]'>
        <div className='shrink-0 border-b py-4 pr-12 pl-5'>
          <SheetTitle>
            {groupName(row, search.dimension ?? 'user')} ·{' '}
            {t('Allocation details')}
          </SheetTitle>
          <SheetDescription className='mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs'>
            <span>
              {date(data.span.start)} – {date(data.span.end - 1)}
            </span>
            <span>
              {t('User spend')} {money(row.totals.price)}
            </span>
            <span>
              {t('Affiliate allocation')} {money(row.totals.commission)}
            </span>
            <span>
              {label} {money(marginAmount)}
            </span>
          </SheetDescription>
          {row.knownCalls < row.count && (
            <p className='quiet mt-2 text-xs'>
              {t('{{ready}} reconciled · {{pending}} pending', {
                ready: row.knownCalls.toLocaleString(locale),
                pending: (row.count - row.knownCalls).toLocaleString(locale),
              })}
            </p>
          )}
        </div>
        <div ref={body} className='min-h-0 flex-1 overflow-y-auto p-4 sm:p-5'>
          <Allocation
            active={active}
            sample={props.data.channelSamples.find(
              (row) => row.channel_id === active.channel_id
            )}
          />
          <CallList
            calls={row.rows}
            active={active}
            pick={(call) => {
              change({ call }, true)
              if (body.current) body.current.scrollTop = 0
            }}
          />
        </div>
      </SheetContent>
    </Sheet>
  )
}

function DetailRows(props: {
  rows: RecordGroup[]
  search: MarginSearch
  change: ChangeSearch
}) {
  const { t } = useTranslation()
  const { money, percent, locale } = useMarginFormat()
  const compact = useMediaQuery('(max-width: 904px)')
  const { rows, search, change } = props
  const dimension = search.dimension ?? 'user'
  const headings = {
    user: t('User'),
    model: t('Model'),
    channel: t('Channel'),
    group: t('Group'),
  }
  const labels = {
    count: t('Calls'),
    price: t('User spend'),
    cost: t('Upstream cost'),
    commission: t('Affiliate allocation'),
    combined: t('Combined cost'),
    margin: t('Margin after affiliate allocation'),
    rate: t('Margin rate'),
  }
  const open = (row: RecordGroup) =>
    change({ panel: 'detail', call: row.rows[0].id })
  const details = (row: RecordGroup) => (
    <Button
      variant='ghost'
      size='sm'
      className='border-border h-8 px-2 text-[var(--blue)]'
      aria-haspopup='dialog'
      onClick={() => open(row)}
    >
      {t('Details')}
      <span className='sr-only'>{groupName(row, dimension)}</span>
    </Button>
  )
  if (compact) {
    return (
      <div className='divide-y'>
        {rows.map((row) => (
          <article key={row.key} className='p-4 wrap-anywhere'>
            <div className='flex flex-wrap items-center gap-2'>
              <b className='min-w-0'>{groupName(row, dimension)}</b>
              <CommissionBadge row={row} />
              <PendingCallsBadge row={row} />
              <div className='ml-auto'>{details(row)}</div>
            </div>
            <div className='mt-3'>
              <SummaryLine stats={row.totals} />
            </div>
            <div className='text-muted-foreground mt-3 flex flex-wrap items-center justify-between gap-1 border-t pt-2.5 text-xs'>
              <span>
                {labels.count} {row.count.toLocaleString(locale)}
              </span>
              <span>
                {labels.combined} {money(row.totals.combined)}
              </span>
              <span>
                {labels.rate} {percent(row.totals.rate)}
              </span>
            </div>
          </article>
        ))}
      </div>
    )
  }
  const sort = search.sort ?? 'price'
  const ascending = search.order === 'asc'
  return (
    <Table aria-label={t('Margin details')} className='margin-table'>
      <TableHeader>
        <TableRow>
          <TableHead>{headings[dimension]}</TableHead>
          {columns.map((column) => {
            const active = column === sort
            const direction = ascending ? 'ascending' : 'descending'
            let Icon = ArrowDownUp
            if (active) Icon = ascending ? ArrowUp : ArrowDown
            return (
              <TableHead key={column} aria-sort={active ? direction : 'none'}>
                <button
                  type='button'
                  className='inline-flex items-center gap-1 hover:text-[var(--blue)]'
                  onClick={() =>
                    change({
                      sort: column,
                      order: active && !ascending ? 'asc' : 'desc',
                      page: undefined,
                    })
                  }
                >
                  {labels[column]} <Icon size={13} aria-hidden />
                </button>
              </TableHead>
            )
          })}
          <TableHead className='w-16'>
            <span className='sr-only'>{t('Details')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key}>
            <TableCell>
              <div className='flex items-center gap-2'>
                <button
                  type='button'
                  className='max-w-52 truncate font-semibold hover:text-[var(--blue)]'
                  aria-haspopup='dialog'
                  title={groupName(row, dimension)}
                  onClick={() => open(row)}
                >
                  {groupName(row, dimension)}
                </button>
                <CommissionBadge row={row} />
              </div>
              <PendingCallsBadge row={row} />
            </TableCell>
            <TableCell>{row.count.toLocaleString(locale)}</TableCell>
            <TableCell>{money(row.totals.price)}</TableCell>
            <TableCell>{money(row.totals.cost)}</TableCell>
            <TableCell
              className={
                row.totals.commission
                  ? 'font-semibold text-[var(--violet)]'
                  : 'text-muted-foreground'
              }
            >
              {money(row.totals.commission)}
            </TableCell>
            <TableCell>{money(row.totals.combined)}</TableCell>
            <TableCell className={tone(row.totals.margin)}>
              {money(row.totals.margin)}
            </TableCell>
            <TableCell className={tone(row.totals.margin)}>
              {percent(row.totals.rate)}
            </TableCell>
            <TableCell>{details(row)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function MarginDetails(props: Props) {
  const { t } = useTranslation()
  const { data, search, change } = props
  const dimension = search.dimension ?? 'user'
  const labels = [t('By user'), t('By channel'), t('By model'), t('By group')]
  const grouped = useMemo(
    () => groupRecords(data.entries, search),
    [data.entries, search]
  )
  const page = Math.min(
    search.page ?? 1,
    Math.max(1, Math.ceil(grouped.length / pageSize))
  )
  const rows = grouped.slice((page - 1) * pageSize, page * pageSize)
  const active =
    search.panel === 'detail'
      ? data.entries.find((call) => call.id === search.call)
      : undefined
  let selected: RecordGroup | undefined
  if (active) {
    const key = dimensionOf(active, dimension)
    selected = grouped.find(
      (group) => group.key === key && group.rows.includes(active)
    )
    if (!selected) {
      // A link from the report summary can point outside the table filters.
      const calls = data.entries.filter(
        (item) => dimensionOf(item, dimension) === key
      )
      selected = summarizeGroup(key, calls)
    }
  }
  const header = useRef<HTMLDivElement>(null)
  return (
    <Card className='min-w-0 gap-0 p-0 tabular-nums'>
      <div
        ref={header}
        className='flex flex-wrap items-center gap-2 border-b px-4 py-3 sm:gap-4 sm:px-5'
      >
        <h2 className='font-semibold'>{t('Margin details')}</h2>
        <div className='min-w-0 max-sm:order-3 max-sm:w-full'>
          <Segments
            options={labels}
            index={dimensions.indexOf(dimension)}
            label={t('Group by')}
            change={(index) =>
              change({ dimension: dimensions[index], page: undefined })
            }
          />
        </div>
        <div className='ml-auto flex flex-wrap justify-end gap-1'>
          <Button
            variant='ghost'
            size='sm'
            aria-pressed={!!search.affiliate}
            className={cn(
              'border-border h-8 max-sm:px-2',
              search.affiliate
                ? 'tint text-[var(--violet)]'
                : 'text-muted-foreground'
            )}
            onClick={() =>
              change({
                affiliate: search.affiliate ? undefined : true,
                page: undefined,
              })
            }
          >
            {search.affiliate ? <Check /> : <HandCoins />}{' '}
            {t('Only with affiliate allocation')}
          </Button>
          <Button
            variant='ghost'
            size='sm'
            aria-pressed={!!search.loss}
            className={cn(
              'border-border h-8 max-sm:px-2',
              search.loss
                ? 'tint text-[var(--negative)]'
                : 'text-muted-foreground'
            )}
            onClick={() =>
              change({ loss: search.loss ? undefined : true, page: undefined })
            }
          >
            {search.loss ? <Check /> : <ListFilter />} {t('Only losses')}
          </Button>
        </div>
      </div>
      <ChannelDiagnostics samples={data.channelSamples} />
      {search.source && (
        <div className='flex flex-wrap items-center gap-2 border-b px-4 py-2'>
          <Button
            variant='ghost'
            size='sm'
            aria-label={t('Clear filters')}
            onClick={() => change({ source: undefined, page: undefined })}
          >
            <SourceBadge source={search.source} /> <X size={14} />
          </Button>
          <span className='text-muted-foreground text-xs'>
            {t(
              'Only calls matching this source are shown below. Period totals are unchanged.'
            )}
          </span>
        </div>
      )}
      <DetailRows rows={rows} search={search} change={change} />
      {!rows.length && (
        <div className='text-muted-foreground p-8 text-center'>
          {t('No results found.')}
        </div>
      )}
      <Pagination
        page={page}
        count={grouped.length}
        select={(next) => {
          change({ page: next })
          header.current?.scrollIntoView({ block: 'start' })
        }}
      />
      {active && selected && (
        <DetailSheet {...props} row={selected} active={active} />
      )}
    </Card>
  )
}
