import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { CircleHelp, Download, Layers3, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Main } from '@/components/layout/components/main'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { downloadCsv, toCsvLine } from '@/features/usage-logs/lib/export'

import { fetchLedger } from './api'
import { MonthPicker, PeriodComparison } from './calendar'
import { MarginCharts } from './charts'
import { Segments } from './controls'
import { MarginDetails } from './details'
import { useMarginFormat } from './format'
import {
  dayStart,
  groupRecords,
  monthKey,
  periods,
  report,
  unitDay,
  type Report,
} from './ledger'
import { ReportFailure, ReportPanel } from './panels'
import type { ChangeSearch, MarginSearch } from './search'
import { MarginSummary } from './summary'

import './margin.css'

const route = getRouteApi('/_authenticated/admin/cost-margin')
const shortcuts = ['today', 'week', 'month', 'current'] as const

function useLedger(start: number, end: number, enabled = true) {
  return useQuery({
    queryKey: ['cost-margin', start, end],
    queryFn: ({ signal }) => fetchLedger(start, end, signal),
    staleTime: 30_000,
    // Closed periods only need a manual refresh. Poll a live period more
    // frequently while recent calls are awaiting their upstream bills.
    refetchInterval: (query) => {
      const now = Date.now() / 1000
      if (end <= now || !query.state.data) return false
      const pending = query.state.data.items.some(
        (row) =>
          row.created_at >= now - 120 && row.cost === null && !row.cost_batch
      )
      return pending ? 5_000 : 15_000
    },
    refetchIntervalInBackground: false,
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
  })
}

function ReportActions(props: {
  result?: Report
  search: MarginSearch
  reload: () => void
  busy: boolean
}) {
  const { t } = useTranslation()
  const { metricLabels } = useMarginFormat()
  const { result, search } = props
  function exportSummary() {
    if (!result) return
    const headings = {
      user: t('User'),
      channel: t('Channel'),
      group: t('Group'),
      model: t('Model'),
    }
    const dimension = search.dimension ?? 'user'
    const lines = [
      toCsvLine([
        headings[dimension],
        t('Calls'),
        t('Reconciled calls'),
        t('Pending calls'),
        ...metricLabels,
        t('Combined cost'),
        t('Margin rate'),
      ]),
    ]
    for (const row of groupRecords(result.entries, search)) {
      const name =
        dimension === 'channel' ? row.rows[0].channel_name || row.key : row.key
      const { price, cost, commission, margin, combined, rate } = row.totals
      const amounts = [price, cost, commission, margin, combined]
      lines.push(
        toCsvLine([
          name,
          String(row.count),
          String(row.knownCalls),
          String(row.count - row.knownCalls),
          ...amounts.map((amount) =>
            amount === null ? '' : String(Number(amount.toFixed(10)))
          ),
          rate === null ? '' : `${(rate * 100).toFixed(2)}%`,
        ])
      )
    }
    downloadCsv(`cost-margin-${result.span.start}-${dimension}.csv`, lines)
  }
  const target = document.querySelector('#account-area-actions')
  const actions = (
    <>
      <Button
        variant='outline'
        size='icon-sm'
        aria-label={t('Refresh')}
        title={t('Refresh')}
        disabled={props.busy}
        onClick={props.reload}
      >
        <RefreshCw className={props.busy ? 'animate-spin' : undefined} />
      </Button>
      <Button
        variant='outline'
        size='icon-sm'
        aria-label={t('Export')}
        title={t('Export')}
        disabled={!result?.entries.length}
        onClick={exportSummary}
      >
        <Download />
      </Button>
    </>
  )
  return target ? (
    createPortal(actions, target)
  ) : (
    <div className='flex gap-1'>{actions}</div>
  )
}

export function CostMargin() {
  const { t } = useTranslation()
  const { periodLabels } = useMarginFormat()
  const navigate = route.useNavigate()
  const search = route.useSearch()
  const change: ChangeSearch = (updates, replace) => {
    void navigate({
      search: (previous) => ({ ...previous, ...updates }),
      replace,
      resetScroll: false,
    })
  }
  const [today, setToday] = useState(() => dayStart(Date.now() / 1000))
  useEffect(() => {
    const timer = window.setTimeout(
      () => setToday(dayStart(Date.now() / 1000)),
      (today + unitDay) * 1000 - Date.now() + 100
    )
    return () => window.clearTimeout(timer)
  }, [today])
  const current = monthKey(today)
  const spans = useMemo(
    () => periods(today, search.month),
    [today, search.month]
  )
  let period = shortcuts.indexOf(search.period ?? 'week')
  if (search.month) period = spans[4] ? 4 : 3
  const span = spans[period]
  const query = useLedger(span.start, span.end)
  const result = useMemo(
    () => query.data && report(query.data, span),
    [query.data, span]
  )
  const comparing = search.panel === 'compare'
  // A past month has its own ledger. Never fetch the intervening months.
  const recent = useLedger(
    Math.min(spans[2].start, spans[3].start),
    spans[0].end,
    comparing
  )
  const windows = useMemo(() => {
    if (!comparing || !recent.data || !result) return
    const ledger = recent.data
    return spans.map((interval, i) =>
      i === period ? result : report(ledger, interval)
    )
  }, [comparing, recent.data, result, spans, period])
  const call = useMemo(() => {
    const rows = result?.entries ?? []
    return (
      rows.find((row) => row.portions.length > 1) ??
      rows.find((row) => row.commission) ??
      rows[0]
    )
  }, [result])
  function choose(index: number, month?: string) {
    change({
      period: shortcuts[index],
      month,
      basis: undefined,
      call: undefined,
      panel: undefined,
      page: undefined,
    })
  }
  const close = () => change({ panel: undefined, call: undefined }, true)
  const reload = () => void query.refetch()

  return (
    <Main className='cost-margin min-w-0'>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        <div className='mx-auto flex w-full max-w-[1600px] flex-col gap-3 p-3 sm:gap-4 sm:p-5 xl:p-6'>
          <div className='margin-header flex flex-wrap items-center justify-between gap-3'>
            <div className='flex items-center gap-2'>
              <h1 className='text-[21px] font-semibold tracking-tight'>
                {t('Cost and margin')}
              </h1>
              <Button
                variant='ghost'
                size='icon-sm'
                className='quiet'
                aria-label={t('Reconciliation rules')}
                title={t('Reconciliation rules')}
                aria-haspopup='dialog'
                onClick={() => change({ panel: 'rules' })}
              >
                <CircleHelp />
              </Button>
            </div>
            <ReportActions
              result={result}
              search={search}
              reload={reload}
              busy={query.isFetching}
            />
            <div className='margin-toolbar ml-auto'>
              <Segments
                label={t('Reporting period')}
                options={periodLabels}
                index={period}
                change={(i) => choose(i)}
              />
              <MonthPicker
                current={current}
                selected={period >= 3 ? span.key : undefined}
                earliest={query.data?.earliest ?? 0}
                choose={(key) => (key === current ? choose(3) : choose(4, key))}
              />
            </div>
            <Button
              className='margin-open h-9 px-3'
              size='sm'
              disabled={!call}
              aria-haspopup='dialog'
              onClick={() =>
                change({
                  panel: 'detail',
                  call: call?.id,
                  dimension: 'user',
                  source: undefined,
                  loss: undefined,
                  affiliate: undefined,
                  page: undefined,
                })
              }
            >
              <Layers3 />
              {t('View allocation details')}
            </Button>
          </div>
          {search.month && search.month !== span.key && (
            <p role='status' className='text-sm text-[var(--gold)]'>
              {t('This month is unavailable. Showing the current month.')}
            </p>
          )}
          {query.isError && (
            <ReportFailure error={query.error} retry={reload} />
          )}
          {query.isPending && (
            <div role='status' className='space-y-4' aria-label={t('Loading…')}>
              <Skeleton className='h-56' />
              <Skeleton className='h-56' />
              <Skeleton className='h-72' />
            </div>
          )}
          {result && (
            <>
              <MarginSummary data={result} change={change} search={search} />
              <MarginCharts data={result} change={change} search={search} />
              <MarginDetails data={result} change={change} search={search} />
            </>
          )}
        </div>
      </div>
      {search.panel === 'rules' && (
        <ReportPanel comparing={false} close={close} />
      )}
      {windows && (
        <PeriodComparison
          windows={windows}
          period={period}
          metric={search.compareMetric ?? 'margin'}
          choose={(i) => choose(i, spans[i].full ? spans[i].key : undefined)}
          pick={(compareMetric) => change({ compareMetric }, true)}
          onClose={close}
        />
      )}
      {comparing && !windows && (
        <ReportPanel comparing close={close}>
          {query.isError || recent.isError ? (
            <ReportFailure
              error={query.error ?? recent.error}
              retry={query.isError ? reload : () => void recent.refetch()}
            />
          ) : (
            <p role='status'>{t('Loading…')}</p>
          )}
        </ReportPanel>
      )}
    </Main>
  )
}
