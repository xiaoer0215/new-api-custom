import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, RefreshCw, Search, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'

import {
  readDispatchStatus,
  type DispatchChannel,
  type DispatchPolicy,
} from './dispatch-api'
import { ChannelLimitRow } from './dispatch-channel-row'
import {
  channelRows,
  channelStateLabels,
  type ChannelFilters,
  type ChannelMonitorRow,
  type ChannelState,
} from './dispatch-channel-rows'
import { ChannelLimitDialog } from './dispatch-limits'

export type ChannelTableOptions = {
  monitoredChannels?: ChannelMonitorRow[]
  filters?: ChannelFilters
  changeFilters?: (filters: ChannelFilters, replace?: boolean) => void
}
type Props = ChannelTableOptions & {
  channels: DispatchChannel[]
  groups: string[]
  userId: number
  saved: DispatchPolicy
  policy: DispatchPolicy
  onChange: (next: DispatchPolicy) => void
  disabled: boolean
  refresh: () => void
  refreshing: boolean
}
const pageSize = 15
const selectClass =
  'w-full min-w-0 [&>select]:h-9 [&>select]:rounded-md [&>select]:border-foreground/55 [&>select]:text-xs'

export function DispatchChannelLimits(props: Props) {
  const { t } = useTranslation()
  const [local, setLocal] = useState<ChannelFilters>({})
  const filters = props.filters ?? local
  const change = props.changeFilters ?? setLocal
  const {
    channelSearch = '',
    channelState = 'enabled',
    channelGroup = '',
    channelEdit,
  } = filters
  const visibleChannelGroup = props.groups.includes(channelGroup)
    ? channelGroup
    : ''
  const editTrigger = useRef<HTMLButtonElement>(null)
  const labels = channelStateLabels(t)
  const live = useQuery({
    queryKey: ['dispatch-status', props.userId, ''],
    queryFn: () => readDispatchStatus(''),
    enabled: props.saved.enabled,
    retry: false,
    gcTime: 0,
    refetchInterval: 15000,
  })
  const rows = useMemo(() => {
    const result = channelRows(
      props.channels,
      props.saved,
      live.data,
      props.monitoredChannels,
      visibleChannelGroup
    )
    // Compute live scope using all memberships, then restrict only the labels
    // and search terms exposed to the operator.
    const selectable = new Set(props.groups)
    for (const row of result) {
      row.groups = row.groups.filter((name) => selectable.has(name))
      row.channel = { ...row.channel, group: row.groups.join(',') }
    }
    const ids = new Set(props.channels.map((c) => c.id))
    for (const id of Object.keys(props.policy.channels)) {
      if (!ids.has(Number(id))) {
        result.push({
          channel: { id: Number(id), name: t('Channel not found'), group: '' },
          groups: [],
          state: 'unknown',
          configured: false,
          missing: true,
        })
      }
    }
    return result.sort(
      (a, b) => Number(b.state === 'enabled') - Number(a.state === 'enabled')
    )
  }, [
    props.channels,
    props.groups,
    props.saved,
    props.policy.channels,
    props.monitoredChannels,
    live.data,
    visibleChannelGroup,
    t,
  ])
  const editing = rows.find(
    (row) => !row.missing && row.channel.id === channelEdit
  )?.channel
  const term = channelSearch.trim().toLowerCase()
  const matched = rows.filter(
    ({ channel, groups }) =>
      (!visibleChannelGroup || groups.includes(visibleChannelGroup)) &&
      (!term ||
        [`#${channel.id}`, channel.name, ...groups].some((text) =>
          text.toLowerCase().includes(term)
        ))
  )
  const configured = matched.filter((row) => row.configured)
  let visible = matched
  if (channelState === 'configured') {
    visible = configured
  } else if (channelState !== 'all') {
    visible = matched.filter((r) => r.state === channelState)
  }
  const pages = Math.max(1, Math.ceil(visible.length / pageSize))
  const page = Math.min(filters.channelPage ?? 1, pages)
  const paged = visible.slice((page - 1) * pageSize, page * pageSize)
  function filter(patch: ChannelFilters, replace = false) {
    change(
      { ...filters, channelEdit: undefined, channelPage: undefined, ...patch },
      replace
    )
  }
  return (
    <div className='@container/limits min-w-0 space-y-3'>
      <div className='grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 @2xl/limits:grid-cols-[minmax(10rem,1fr)_minmax(9rem,0.65fr)_minmax(9rem,0.65fr)_auto]'>
        <div className='relative col-span-full min-w-0 @2xl/limits:col-span-1'>
          <Search
            aria-hidden
            className='text-muted-foreground pointer-events-none absolute start-3 top-2.5 size-4'
          />
          <Input
            type='search'
            maxLength={256}
            aria-label={t('Channel name or ID')}
            placeholder={t('Channel name or ID')}
            className='border-foreground/55 h-9 rounded-md ps-9 text-sm'
            value={channelSearch}
            onChange={(e) =>
              filter({ channelSearch: e.target.value || undefined }, true)
            }
          />
        </div>
        <NativeSelect
          className={selectClass}
          aria-label={t('Filter by group')}
          value={visibleChannelGroup}
          onChange={(e) =>
            filter({ channelGroup: e.target.value || undefined })
          }
        >
          <NativeSelectOption value=''>{t('All groups')}</NativeSelectOption>
          {props.groups.map((group) => (
            <NativeSelectOption key={group} value={group}>
              {group}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          className={selectClass}
          aria-label={t('Status')}
          value={channelState}
          onChange={(e) =>
            filter({
              channelState: e.target.value as ChannelFilters['channelState'],
            })
          }
        >
          <NativeSelectOption value='all'>
            {t('All statuses')} ({matched.length})
          </NativeSelectOption>
          <NativeSelectOption value='configured'>
            {t('Configured')} ({configured.length})
          </NativeSelectOption>
          {(Object.keys(labels) as ChannelState[]).map((state) => (
            <NativeSelectOption key={state} value={state}>
              {labels[state]} ({matched.filter((r) => r.state === state).length}
              )
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button
          aria-label={t('Refresh')}
          title={t('Refresh')}
          variant='outline'
          size='icon'
          className='size-9 rounded-md'
          disabled={props.refreshing || live.isFetching || props.disabled}
          onClick={() => {
            props.refresh()
            if (props.saved.enabled) void live.refetch()
          }}
        >
          <RefreshCw
            aria-hidden
            className={cn(
              'size-4',
              (props.refreshing || live.isFetching) && 'animate-spin'
            )}
          />
        </Button>
      </div>
      {live.isError && (
        <p role='alert' className='text-destructive text-xs'>
          {t('Live load')} · {t('Loading failed')}
        </p>
      )}
      <div className='flex flex-wrap items-center gap-2 text-xs'>
        <Button
          type='button'
          size='sm'
          variant={channelState === 'configured' ? 'secondary' : 'outline'}
          aria-pressed={channelState === 'configured'}
          className='h-8 gap-2 rounded-md px-2.5 text-xs'
          onClick={() =>
            filter({
              channelState:
                channelState === 'configured' ? undefined : 'configured',
            })
          }
        >
          {t('Configured')}{' '}
          <span className='tabular-nums'>{configured.length}</span>
        </Button>
        {(term || visibleChannelGroup || channelState !== 'enabled') && (
          <>
            <span role='status' className='text-muted-foreground'>
              {t('{{count}} channels', { count: visible.length })}
            </span>
            <Button
              size='sm'
              variant='ghost'
              className='ms-auto'
              onClick={() => change({})}
            >
              <X aria-hidden />
              {t('Clear filters')}
            </Button>
          </>
        )}
      </div>
      <div className='min-w-0 overflow-hidden rounded-md border'>
        <Table
          aria-label={t('Channel limits')}
          className='table-fixed @max-2xl/limits:block @max-2xl/limits:[&_tbody]:block @max-2xl/limits:[&_td[colspan]]:block @max-2xl/limits:[&_tr:has(>td[colspan])]:block @max-2xl/limits:[&_tr:has(>td[colspan])]:h-auto!'
        >
          <TableHeader className='@max-2xl/limits:sr-only'>
            <TableRow>
              <TableHead className='ps-3'>{t('Channel')}</TableHead>
              <TableHead className='w-[17%] whitespace-normal'>
                {t('Group')}
              </TableHead>
              <TableHead className='w-[16%] whitespace-normal'>
                {t('Status')}
              </TableHead>
              <TableHead className='w-[20%] whitespace-normal'>
                {t('Concurrent requests')}
                <span className='block text-[11px]'>RPM / TPM</span>
              </TableHead>
              <TableHead className='w-[17%] whitespace-normal'>
                {t('Shared pool')}
                <span className='block text-[11px]'>
                  {t('Maximum upstream multiplier')}
                </span>
              </TableHead>
              <TableHead className='w-20 pe-3 text-end whitespace-normal'>
                {t('Actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paged.map((row) => (
              <ChannelLimitRow
                key={row.channel.id}
                row={row}
                policy={props.policy}
                saved={props.saved}
                disabled={props.disabled}
                onChange={props.onChange}
                onEdit={(trigger) => {
                  editTrigger.current = trigger
                  change({ ...filters, channelEdit: row.channel.id })
                }}
              />
            ))}
            {!paged.length && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className='text-muted-foreground h-24 text-center whitespace-normal'
                >
                  {t('No matching channels')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {pages > 1 && (
          <div className='flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs'>
            <span>{t('{{count}} channels', { count: visible.length })}</span>
            <div className='flex items-center gap-2'>
              <Button
                variant='outline'
                size='icon'
                className='size-8'
                aria-label={t('Previous page')}
                disabled={page === 1}
                onClick={() =>
                  filter({ channelPage: page > 2 ? page - 1 : undefined })
                }
              >
                <ChevronLeft />
              </Button>
              <span>
                {t('Page {{page}} of {{total}}', { page, total: pages })}
              </span>
              <Button
                variant='outline'
                size='icon'
                className='size-8'
                aria-label={t('Next page')}
                disabled={page === pages}
                onClick={() => filter({ channelPage: page + 1 })}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </div>
      {editing && (
        <ChannelLimitDialog
          key={editing.id}
          channel={editing}
          policy={props.policy}
          disabled={props.disabled}
          onChange={props.onChange}
          finalFocus={editTrigger}
          onClose={() => change({ ...filters, channelEdit: undefined }, true)}
        />
      )}
    </div>
  )
}
