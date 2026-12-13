import { useQuery } from '@tanstack/react-query'
import {
  RefreshCw,
  Settings2,
  ChevronLeft,
  ChevronRight,
  History,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
} from '@/components/ui/table'
import { getChannel } from '@/features/channels/api'
import { toIntlLocale } from '@/i18n/languages'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { ChanshuiAuditCell } from './chanshui-audit'
import {
  useChanshuiAudits,
  useChanshuiPlans,
  type AuditChannel,
} from './chanshui-audit-api'
import { ChanshuiHistory } from './chanshui-history'
import { ChanshuiPlans } from './chanshui-plans'

const badges = {
  passed: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  degraded: 'bg-red-500/10 text-red-700 dark:text-red-400',
  unknown: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  running: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  untested: 'bg-muted text-muted-foreground',
}
const bars = {
  passed: 'bg-emerald-500',
  degraded: 'bg-red-500',
  unknown: 'bg-amber-500',
  running: 'bg-blue-500',
  submitting: 'bg-blue-500',
}

function ChannelSettings({ row }: { row: AuditChannel }) {
  const { t } = useTranslation()
  const owner = useAuthStore((s) => s.auth.user?.id)
  const channel = useQuery({
    queryKey: ['audit-channel', owner, row.id],
    queryFn: async () => requireServerSuccess(await getChannel(row.id)).data,
  })
  if (channel.isPending) return <p>{t('Loading…')}</p>
  if (!channel.data) return <p role='alert'>{t('Failed to load')}</p>
  return (
    <ChanshuiAuditCell
      channel={channel.data}
      audit={row.recent?.[0]}
      loading={false}
      failed={false}
    />
  )
}

export function ChannelOperations() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const plans = useChanshuiPlans()
  const audits = useChanshuiAudits()
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(10)
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const [filter, setFilter] = useState('all')
  const [panel, setPanel] = useState<{
    mode: 'history' | 'config'
    id?: number
  }>()
  const rows = audits.data ?? []
  const selected = rows.find((r) => r.id === panel?.id)
  const configured = new Map(
    (plans.data?.plans ?? []).map((p) => [p.channel_id, p.model])
  )
  const labels = {
    all: t('All'),
    passed: t('Passed'),
    degraded: t('Quality degraded'),
    unknown: t('Audit inconclusive'),
    running: t('Running'),
    untested: t('Not tested'),
    missing: t('Not configured'),
  }
  const groups = new Set<string>()
  const matches = rows
    .map((row) => {
      const names = (row.group_names || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      names.forEach((name) => groups.add(name))
      const latest = row.recent?.[0]
      const model = configured.get(row.id) || latest?.model || '—'
      const status: keyof typeof badges =
        latest?.status === 'submitting'
          ? 'running'
          : (latest?.status ?? 'untested')
      return { row, names, model, latest, status }
    })
    .filter(
      ({ row, names, model, latest }) =>
        (!group || names.includes(group)) &&
        [`#${row.id}`, row.name, model, latest?.model, latest?.detected_model]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase())
    )
  const accepts = (key: string, item: (typeof matches)[number]) =>
    key === 'all' ||
    (key === 'missing' ? !configured.has(item.row.id) : item.status === key)
  const filtered = matches.filter((item) => accepts(filter, item))
  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const current = Math.min(page, pages)
  const summary = [
    [t('Total degradations'), rows.reduce((sum, r) => sum + r.degraded, 0)],
    [t('Channels with degradation'), rows.filter((r) => r.degraded > 0).length],
    [t('Completed audits'), rows.reduce((sum, r) => sum + r.completed, 0)],
  ] as const
  function history(id?: number) {
    setPanel({ mode: 'history', id })
  }
  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {t('Chanshui fingerprint audit')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button variant='outline' onClick={() => history()}>
          <History />
          {t('History')}
        </Button>
        <Button
          variant='outline'
          disabled={audits.isFetching || plans.isFetching}
          onClick={() => {
            void plans.refetch()
            void audits.refetch()
          }}
        >
          <RefreshCw />
          {t('Refresh')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='w-full min-w-0 space-y-4'>
          <ChanshuiPlans query={plans} />
          {audits.isError && (
            <p role='alert' className='text-destructive'>
              {t('Some channel quality data could not be loaded.')}
            </p>
          )}
          <Card className='grid grid-cols-3 gap-0 divide-x py-0'>
            {summary.map(([label, value]) => (
              <div
                key={label}
                className='flex flex-wrap items-center justify-between gap-1 p-3 first:bg-red-500/5 first:[&_strong]:text-red-600 dark:first:[&_strong]:text-red-400'
              >
                <span className='text-muted-foreground text-xs'>{label}</span>
                <strong className='text-xl tabular-nums'>
                  {audits.data ? value.toLocaleString(locale) : '—'}
                </strong>
              </div>
            ))}
          </Card>
          <Card className='gap-0 py-0'>
            <div className='flex flex-wrap items-center justify-between gap-2 border-b p-3'>
              <div className='flex flex-wrap gap-1'>
                {Object.entries(labels).map(([key, label]) => (
                  <Button
                    key={key}
                    size='sm'
                    variant='ghost'
                    aria-pressed={filter === key}
                    className='aria-pressed:bg-blue-500/10 aria-pressed:text-blue-700 dark:aria-pressed:text-blue-300'
                    onClick={() => {
                      setPage(1)
                      setFilter(key)
                    }}
                  >
                    {label}
                    <span className='bg-muted rounded px-1 text-xs tabular-nums'>
                      {key === 'missing' && !plans.data
                        ? '—'
                        : matches.filter((item) => accepts(key, item)).length}
                    </span>
                  </Button>
                ))}
              </div>
              <div className='flex w-full gap-2 sm:w-auto'>
                <NativeSelect
                  aria-label={t('Group')}
                  className='max-w-44'
                  value={group}
                  onChange={(e) => {
                    setPage(1)
                    setGroup(e.target.value)
                  }}
                >
                  <option value=''>{t('All groups')}</option>
                  {[...groups].sort().map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </NativeSelect>
                <Input
                  type='search'
                  aria-label={t('Search channels')}
                  placeholder={t('Channel name, ID or model')}
                  value={search}
                  className='min-w-0 sm:w-52'
                  onChange={(e) => {
                    setPage(1)
                    setSearch(e.target.value)
                  }}
                />
              </div>
            </div>
            <div className='max-h-[65dvh] overflow-auto'>
              <Table
                withContainer={false}
                className='[&_th]:bg-muted [&_tr]:border-border [&_tbody_tr:nth-child(even)]:bg-muted/30 [&_tbody_tr]:h-9 [&_td]:border-r [&_td]:py-1 [&_td]:text-xs [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:h-9 [&_th]:border-r [&_th]:text-xs'
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('Channel')}</TableHead>
                    <TableHead className='hidden md:table-cell'>
                      {t('Group')}
                    </TableHead>
                    <TableHead className='hidden sm:table-cell'>
                      {t('Model')}
                    </TableHead>
                    <TableHead>{t('Result')}</TableHead>
                    <TableHead className='hidden xl:table-cell'>
                      {t('Detected model / reason')}
                    </TableHead>
                    <TableHead className='hidden text-center lg:table-cell'>
                      {t('Last 10 audits')}
                    </TableHead>
                    <TableHead className='hidden md:table-cell'>
                      {t('Time')}
                    </TableHead>
                    <TableHead className='text-right'>
                      {t('Total degradations')}
                    </TableHead>
                    <TableHead className='text-center'>
                      {t('Actions')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered
                    .slice((current - 1) * size, current * size)
                    .map(({ row, latest, model, status }) => {
                      const info =
                        latest?.detected_model ||
                        latest?.reason?.replaceAll(
                          /http_(\d{3})/gi,
                          'HTTP $1'
                        ) ||
                        '—'
                      const action = configured.has(row.id)
                        ? t('Configure')
                        : t('Add')
                      return (
                        <TableRow key={row.id}>
                          <TableCell>
                            <button
                              type='button'
                              className='max-w-28 truncate align-middle hover:underline lg:max-w-48'
                              title={row.name}
                              onClick={() => history(row.id)}
                            >
                              {row.name}
                            </button>{' '}
                            <span className='text-muted-foreground'>
                              #{row.id}
                            </span>
                            {row.status !== 1 && (
                              <span className='text-muted-foreground'>
                                {' '}
                                · {t('Disabled')}
                              </span>
                            )}
                            <div className='text-muted-foreground max-w-32 truncate sm:hidden'>
                              {model}
                            </div>
                          </TableCell>
                          <TableCell
                            className='hidden max-w-44 truncate md:table-cell'
                            title={row.group_names}
                          >
                            {row.group_names || '—'}
                          </TableCell>
                          <TableCell
                            className='hidden max-w-52 truncate sm:table-cell'
                            title={model}
                          >
                            {model}
                          </TableCell>
                          <TableCell>
                            <button
                              type='button'
                              className={`rounded px-2 py-1 ${badges[status]}`}
                              onClick={() => history(row.id)}
                            >
                              {labels[status]}
                            </button>
                          </TableCell>
                          <TableCell
                            className='hidden max-w-48 truncate xl:table-cell'
                            title={info}
                          >
                            {info}
                          </TableCell>
                          <TableCell className='hidden text-center lg:table-cell'>
                            {row.recent?.length ? (
                              <button
                                type='button'
                                className='inline-flex gap-0.5'
                                aria-label={`${t('History')} · ${row.name}`}
                                onClick={() => history(row.id)}
                              >
                                {[...row.recent].reverse().map((a) => (
                                  <span
                                    key={a.id}
                                    title={`${
                                      labels[
                                        a.status === 'submitting'
                                          ? 'running'
                                          : a.status
                                      ]
                                    } · ${a.model}`}
                                    className={`h-3.5 w-1.5 rounded-[2px] ${
                                      bars[a.status]
                                    }`}
                                  />
                                ))}
                              </button>
                            ) : (
                              '—'
                            )}
                          </TableCell>
                          <TableCell className='text-muted-foreground hidden md:table-cell'>
                            {latest
                              ? new Date(
                                  latest.created_at * 1000
                                ).toLocaleString(locale, {
                                  month: '2-digit',
                                  day: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '—'}
                          </TableCell>
                          <TableCell className='text-right'>
                            <button
                              type='button'
                              className={
                                row.degraded
                                  ? 'text-red-600 hover:underline dark:text-red-400'
                                  : 'text-muted-foreground'
                              }
                              onClick={() => history(row.id)}
                            >
                              {t('{{value}} times', {
                                value: row.degraded.toLocaleString(locale),
                              })}
                            </button>
                          </TableCell>
                          <TableCell className='text-center'>
                            <Button
                              size='sm'
                              variant='ghost'
                              disabled={!plans.data}
                              className='h-6 text-blue-700 dark:text-blue-300'
                              onClick={() =>
                                setPanel({ mode: 'config', id: row.id })
                              }
                            >
                              <Settings2 className='hidden sm:block' />
                              {action}
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  {!filtered.length && (
                    <TableRow>
                      <TableCell className='text-center' colSpan={9}>
                        {audits.isPending ? t('Loading…') : t('No data yet')}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            <footer className='flex flex-wrap items-center justify-end gap-2 border-t p-3 text-xs'>
              <span className='mr-auto'>
                {t('Total')} · {filtered.length}
              </span>
              <NativeSelect
                size='sm'
                aria-label={t('Rows per page')}
                value={size}
                onChange={(e) => {
                  setPage(1)
                  setSize(Number(e.target.value))
                }}
              >
                {[10, 20, 50].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </NativeSelect>
              <Button
                variant='outline'
                size='icon-sm'
                aria-label={t('Previous')}
                disabled={current === 1}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft />
              </Button>
              {current} / {pages}
              <Button
                variant='outline'
                size='icon-sm'
                aria-label={t('Next')}
                disabled={current === pages}
                onClick={() => setPage(current + 1)}
              >
                <ChevronRight />
              </Button>
            </footer>
          </Card>
        </div>
        <Dialog
          open={!!panel}
          onOpenChange={(open) => {
            if (!open) setPanel(undefined)
          }}
        >
          <DialogContent className='sm:max-w-4xl'>
            <DialogTitle>
              {panel?.mode === 'config'
                ? t('Channel configuration')
                : t('History')}{' '}
              {selected && `#${selected.id} · ${selected.name}`}
            </DialogTitle>
            {panel?.mode === 'history' && (
              <ChanshuiHistory key={panel.id} channelId={panel.id} />
            )}
            {panel?.mode === 'config' && selected && (
              <ChannelSettings key={selected.id} row={selected} />
            )}
          </DialogContent>
        </Dialog>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
