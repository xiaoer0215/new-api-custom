/*
Copyright (C) 2023-2026 QuantumNous
*/
import { getRouteApi } from '@tanstack/react-router'
import { isAxiosError } from 'axios'
import {
  CheckCircle2,
  ClipboardCheck,
  Info,
  Layers,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Main } from '@/components/layout/components/main'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { ForbiddenError } from '@/features/errors/forbidden'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { useStatus } from '@/hooks/use-status'
import { cn } from '@/lib/utils'

import { useGroupQuality } from './api'
import { GroupDetails } from './detail'
import { DisplaySettings } from './display-settings'
import { GroupFilter } from './group-filter'
import { GroupResults } from './group-results'
import {
  aggregate,
  selectedChannel,
  selectGroups,
  type Change,
  type Result,
} from './quality'
import { Legend } from './results'
import { useResults } from './use-results'

const route = getRouteApi('/_authenticated/group-quality')
export function GroupQuality() {
  const { loading, isPlaceholderData } = useStatus()
  const visible = useIsSidebarModuleVisible('/group-quality')
  if (loading || isPlaceholderData) return null
  if (!visible) return <ForbiddenError />
  return <QualityBoard />
}

function QualityBoard() {
  const { t } = useTranslation()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const change: Change = (patch, replace = false) => {
    void navigate({
      search: (old) => ({ ...old, ...patch }),
      replace,
      resetScroll: false,
    })
  }
  const query = useGroupQuality()
  const [help, setHelp] = useState(false)
  const { labels, percent, stamp } = useResults()
  const period = search.hours ?? 48
  const data = useMemo(
    () => aggregate(query.data ?? { groups: [], now: 0 }, period, search.scope),
    [query.data, period, search.scope]
  )
  const selected = selectedChannel(data.rows, search)
  useEffect(() => {
    if (!query.isSuccess) return
    const missingScope = search.scope && !data.groups
    if (!missingScope && (!search.group || selected)) return
    void navigate({
      search: (old) => ({
        ...old,
        scope: missingScope ? undefined : old.scope,
        group: undefined,
        channel: undefined,
        run: undefined,
        age: undefined,
      }),
      replace: true,
      resetScroll: false,
    })
  }, [
    navigate,
    query.isSuccess,
    search.scope,
    data.groups,
    search.group,
    selected,
  ])
  if (isAxiosError(query.error) && query.error.response?.status === 403) {
    return <ForbiddenError />
  }
  const rows = selectGroups(data.rows, search)
  const stats = [
    {
      icon: Layers,
      label: t('Groups'),
      value: data.groups,
      color: 'text-blue-500',
    },
    {
      icon: ClipboardCheck,
      label: t('Valid tests'),
      value: data.totals.valid,
      color: 'text-violet-500',
    },
    {
      icon: CheckCircle2,
      label: t('Pass rate'),
      value: percent(data.totals.rate),
      color: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      icon: TriangleAlert,
      label: labels.degraded,
      value: data.totals.bad,
      color: 'text-rose-600 dark:text-rose-400',
    },
  ]
  const cards = search.display !== 'list'
  return (
    <Main>
      <div className='min-h-0 flex-1 overflow-y-auto bg-slate-50/70 p-3 sm:p-5 dark:bg-transparent'>
        <div className='@container mx-auto w-full max-w-[1400px] space-y-4'>
          <header className='flex flex-wrap items-center justify-between gap-4'>
            <div>
              <h1 className='text-xl font-semibold tracking-tight sm:text-2xl'>
                {t('Group quality')}
              </h1>
              <div className='text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs'>
                <span>{t('Pelican animation and candy reasoning')}</span>
                <button
                  type='button'
                  onClick={() => setHelp(true)}
                  className='inline-flex items-center gap-1 text-blue-600 dark:text-blue-400'
                >
                  <Info size={13} />
                  {t('How results are calculated')}
                </button>
              </div>
            </div>
            <dl className='bg-card grid w-full grid-cols-2 gap-y-3 divide-x rounded-lg border py-3 @sm:grid-cols-4 @3xl:w-auto @3xl:min-w-[50%]'>
              {stats.map(({ icon: Icon, label, value, color }, i) => (
                <div key={label} className='min-w-0 px-3 sm:px-4'>
                  <dt className='text-muted-foreground flex items-center gap-1.5 text-xs'>
                    <Icon className={cn('size-4 shrink-0', color)} />
                    {label}
                  </dt>
                  <dd
                    className={cn(
                      'mt-1 text-lg font-semibold tabular-nums sm:text-2xl',
                      i > 1 && color
                    )}
                  >
                    {query.data && !query.isError ? value : '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </header>
          <div className='bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3'>
            <div className='flex flex-wrap items-center gap-2'>
              <h2 className='text-sm font-semibold'>{t('Quality tests')}</h2>
              {query.data && (
                <span className='text-muted-foreground text-xs'>
                  {t('Updated')} {stamp(query.data.now)}
                </span>
              )}
              <div className='bg-muted inline-flex gap-1 rounded-md border p-0.5'>
                <Button
                  size='icon-sm'
                  variant='ghost'
                  aria-pressed={cards}
                  title={t('Animation cards')}
                  aria-label={t('Animation cards')}
                  onClick={() => change({ display: undefined })}
                  className={cn(cards && 'bg-card text-blue-500 shadow-xs')}
                >
                  <LayoutGrid />
                </Button>
                <Button
                  size='icon-sm'
                  variant='ghost'
                  aria-pressed={!cards}
                  title={t('List')}
                  aria-label={t('List')}
                  onClick={() => change({ display: 'list' })}
                  className={cn(!cards && 'bg-card text-blue-500 shadow-xs')}
                >
                  <List />
                </Button>
              </div>
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={t('Refresh')}
                title={t('Refresh')}
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                <RefreshCw
                  className={cn(query.isFetching && 'motion-safe:animate-spin')}
                />
              </Button>
              <DisplaySettings />
            </div>
            {query.isSuccess && (
              <GroupFilter
                groups={query.data.groups}
                scope={search.scope}
                change={change}
              />
            )}
            <div className='grid w-full grid-cols-2 items-center gap-2 @md:flex @md:flex-wrap @3xl:w-auto'>
              <label className='relative col-span-2 min-w-32 flex-1 @3xl:max-w-48'>
                <Search className='text-muted-foreground absolute top-2 left-2 size-4' />
                <Input
                  className='h-8 pl-8 text-xs'
                  type='search'
                  maxLength={150}
                  value={search.q ?? ''}
                  placeholder={t('Search groups')}
                  aria-label={t('Search groups')}
                  onChange={(e) =>
                    change(
                      { q: e.target.value || undefined, scope: undefined },
                      true
                    )
                  }
                />
              </label>
              <NativeSelect
                className='w-full min-w-0 @md:w-fit'
                aria-label={t('All results')}
                value={search.filter ?? ''}
                onChange={(e) =>
                  change({
                    filter: (e.target.value || undefined) as Result | undefined,
                  })
                }
              >
                <NativeSelectOption value=''>
                  {t('All results')}
                </NativeSelectOption>
                {Object.entries(labels).map(([value, label]) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect
                className='w-full min-w-0 @md:w-fit'
                aria-label={t('Time range')}
                value={period}
                onChange={(e) =>
                  change({ hours: Number(e.target.value) as 12 | 24 | 48 })
                }
              >
                {[48, 24, 12].map((hours) => (
                  <NativeSelectOption key={hours} value={hours}>
                    {t('Last {{hours}} hours', { hours })}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </div>
          {query.isPending && (
            <div
              role='status'
              className='text-muted-foreground py-16 text-center'
            >
              {t('Loading')}
            </div>
          )}
          {query.isError && (
            <p role='alert' className='py-16 text-center text-sm'>
              {t('Failed to load data')}{' '}
              <Button variant='outline' onClick={() => void query.refetch()}>
                {t('Retry')}
              </Button>
            </p>
          )}
          {query.isSuccess && !rows.length && (
            <p
              role='status'
              className='bg-card text-muted-foreground rounded-lg border px-4 py-16 text-center text-sm'
            >
              {data.rows.length
                ? t('No matches found')
                : t(
                    'No completed tests are available for your groups in this period.'
                  )}
            </p>
          )}
          {query.isSuccess && rows.length > 0 && (
            <>
              <GroupResults
                rows={rows}
                search={search}
                change={change}
                obscured={!!selected || help}
              />
              <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-2 pb-3 text-xs'>
                <span>
                  {t('Groups')} · {new Set(rows.map((row) => row.key)).size}
                  <span className='mx-2'>/</span>
                  {t('Channels')} · {rows.length}
                </span>
                <Legend />
              </div>
            </>
          )}
          {query.isSuccess && selected && (
            <GroupDetails row={selected} search={search} change={change} />
          )}
          <Dialog open={help} onOpenChange={setHelp}>
            <DialogContent className='sm:max-w-lg'>
              <DialogTitle className='pr-7'>
                {t('How results are calculated')}
              </DialogTitle>
              <DialogDescription>
                {t(
                  'Each bar represents one hour. If a test showed degradation, its sample takes priority. Select a bar to inspect individual tests.'
                )}
              </DialogDescription>
              <p>
                {t(
                  'Pass rate includes only passed and degraded tests. Shared tests count once in the overall totals.'
                )}
              </p>
              <p>
                {t(
                  'The candy puzzle is scored separately. A correct animation can still have a wrong answer.'
                )}
              </p>
              <Legend />
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </Main>
  )
}
