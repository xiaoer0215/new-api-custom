/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useQueryClient, useIsFetching, useQuery } from '@tanstack/react-query'
import { useNavigate, getRouteApi } from '@tanstack/react-router'
import type { Table } from '@tanstack/react-table'
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ListFilter,
  Search,
} from 'lucide-react'
import { useState, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { InboxSelect } from '@/components/console/inbox'
import { DataTableViewOptions } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { getGroups } from '@/features/users/api'
import { getUserGroups } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import { LOG_TYPE_ALL_VALUE, LOG_TYPE_FILTERS } from '../constants'
import { buildSearchParams } from '../lib/filter'
import { getDefaultTimeRange } from '../lib/utils'
import type { CommonLogFilters } from '../types'
import { CommonLogsStats } from './common-logs-stats'
import { CompactDateTimeRangePicker } from './compact-date-time-range-picker'
import { ExportLogsDialog } from './dialogs/export-logs-dialog'
import { LogSectionTabs } from './log-page-navigation'
import { LogsFilterField, LogsFilterInput } from './logs-filter-toolbar'
import { useLogsViewScope, useUsageLogsContext } from './usage-logs-provider'

const route = getRouteApi('/_authenticated/usage-logs/$section')

type LogTypeValue = (typeof LOG_TYPE_FILTERS)[number]['value']
const logTypeValueSet = new Set<string>(
  LOG_TYPE_FILTERS.map((type) => type.value)
)

type QuickField =
  | 'model'
  | 'token'
  | 'group'
  | 'requestId'
  | 'upstreamRequestId'
  | 'username'
  | 'channel'

type CommonLogDraft = {
  sourceKey: string
  filters: CommonLogFilters
  logType: LogTypeValue
}

function isLogTypeValue(value: string): value is LogTypeValue {
  return logTypeValueSet.has(value)
}

function getLogTypeValue(value: unknown): LogTypeValue {
  return Array.isArray(value) &&
    value.length === 1 &&
    typeof value[0] === 'string' &&
    isLogTypeValue(value[0])
    ? value[0]
    : LOG_TYPE_ALL_VALUE
}

function buildSearchSourceKey(values: {
  startTime?: unknown
  endTime?: unknown
  channel?: unknown
  model?: unknown
  token?: unknown
  group?: unknown
  username?: unknown
  requestId?: unknown
  upstreamRequestId?: unknown
  type?: unknown
}) {
  return [
    values.startTime,
    values.endTime,
    values.channel,
    values.model,
    values.token,
    values.group,
    values.username,
    values.requestId,
    values.upstreamRequestId,
    Array.isArray(values.type) ? values.type.join(',') : values.type,
  ]
    .map((value) => String(value ?? ''))
    .join('\u001f')
}

interface CommonLogsFilterBarProps<TData> {
  table: Table<TData>
}

export function CommonLogsFilterBar<TData>(
  props: CommonLogsFilterBarProps<TData>
) {
  const { t } = useTranslation()
  const [filterOpen, setFilterOpen] = useState(false)
  const [expanded, setExpanded] = useState(true)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const searchParams = route.useSearch()
  const {
    isAdminView: isAdmin,
    canManageScope,
    viewScope,
    setViewScope,
  } = useLogsViewScope()
  const { sensitiveVisible, setSensitiveVisible } = useUsageLogsContext()
  const [quickField, setQuickField] = useState<QuickField>('model')
  const quickOptions: { value: QuickField; label: string }[] = [
    { value: 'model', label: t('Model Name') },
    { value: 'token', label: t('Token Name') },
    { value: 'group', label: t('Group') },
    { value: 'requestId', label: t('Request ID') },
    { value: 'upstreamRequestId', label: t('Upstream Request ID') },
  ]
  if (isAdmin) {
    quickOptions.push(
      { value: 'username', label: t('Username') },
      { value: 'channel', label: t('Channel ID') }
    )
  }
  const selectedField =
    quickOptions.find((item) => item.value === quickField) ?? quickOptions[0]
  const fetchingLogs = useIsFetching({ queryKey: ['logs'] })
  const { data: adminGroups } = useQuery({
    queryKey: ['groups'],
    queryFn: async () => requireServerSuccess(await getGroups()),
    enabled: isAdmin,
  })
  const { data: userGroups } = useQuery({
    queryKey: ['user-groups'],
    queryFn: async () => requireServerSuccess(await getUserGroups()),
    enabled: !isAdmin,
  })
  const groupOptions = useMemo(() => {
    const groups = isAdmin
      ? (adminGroups?.data ?? [])
      : Object.keys(userGroups?.data ?? {})
    return groups
      .filter((group) => group !== 'auto')
      .map((group) => ({ label: group, value: group }))
  }, [isAdmin, adminGroups, userGroups])

  const searchState = useMemo<CommonLogDraft>(() => {
    const { start, end } = getDefaultTimeRange()
    const sourceValues = {
      startTime: searchParams.startTime,
      endTime: searchParams.endTime,
      channel: searchParams.channel,
      model: searchParams.model,
      token: searchParams.token,
      group: searchParams.group,
      username: searchParams.username,
      requestId: searchParams.requestId,
      upstreamRequestId: searchParams.upstreamRequestId,
      type: searchParams.type,
    }
    const filters: CommonLogFilters = {
      startTime: searchParams.startTime
        ? new Date(searchParams.startTime)
        : start,
      endTime: searchParams.endTime ? new Date(searchParams.endTime) : end,
      channel: searchParams.channel || undefined,
      model: searchParams.model || undefined,
      token: searchParams.token || undefined,
      group: searchParams.group || undefined,
      username: searchParams.username || undefined,
      requestId: searchParams.requestId || undefined,
      upstreamRequestId: searchParams.upstreamRequestId || undefined,
    }
    return {
      sourceKey: buildSearchSourceKey(sourceValues),
      filters,
      logType: getLogTypeValue(searchParams.type),
    }
  }, [
    searchParams.startTime,
    searchParams.endTime,
    searchParams.channel,
    searchParams.model,
    searchParams.token,
    searchParams.group,
    searchParams.username,
    searchParams.requestId,
    searchParams.upstreamRequestId,
    searchParams.type,
  ])
  const [draft, setDraft] = useState<CommonLogDraft>(() => searchState)
  const activeDraft =
    draft.sourceKey === searchState.sourceKey ? draft : searchState
  const filters = activeDraft.filters
  const logType = activeDraft.logType

  const handleChange = useCallback(
    (field: keyof CommonLogFilters, value: Date | string | undefined) => {
      setDraft((current) => {
        const base =
          current.sourceKey === searchState.sourceKey ? current : searchState
        return {
          sourceKey: searchState.sourceKey,
          filters: { ...base.filters, [field]: value },
          logType: base.logType,
        }
      })
    },
    [searchState]
  )

  const handleApply = useCallback(
    (nextFilters: CommonLogFilters = filters, nextType = logType) => {
      setFilterOpen(false)
      const filterParams = buildSearchParams(nextFilters, 'common')
      navigate({
        to: '/usage-logs/$section',
        params: { section: 'common' },
        search: {
          ...filterParams,
          type: [nextType],
          page: 1,
        },
      })
      queryClient.invalidateQueries({ queryKey: ['logs'] })
      queryClient.invalidateQueries({ queryKey: ['usage-logs-stats'] })
      queryClient.invalidateQueries({ queryKey: ['usage-logs-trend'] })
    },
    [filters, logType, navigate, queryClient]
  )

  const handleReset = useCallback(() => {
    const { start, end } = getDefaultTimeRange()
    const resetFilters: CommonLogFilters = { startTime: start, endTime: end }
    const resetSearch = {
      type: [LOG_TYPE_ALL_VALUE],
      startTime: start.getTime(),
      endTime: end.getTime(),
    }
    setDraft({
      sourceKey: buildSearchSourceKey(resetSearch),
      filters: resetFilters,
      logType: LOG_TYPE_ALL_VALUE,
    })

    navigate({
      to: '/usage-logs/$section',
      params: { section: 'common' },
      search: {
        page: 1,
        ...resetSearch,
      },
    })
    queryClient.invalidateQueries({ queryKey: ['logs'] })
    queryClient.invalidateQueries({ queryKey: ['usage-logs-stats'] })
    queryClient.invalidateQueries({ queryKey: ['usage-logs-trend'] })
  }, [navigate, queryClient])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleApply()
    },
    [handleApply]
  )

  const hasExpandedFilters =
    !!filters.token ||
    !!filters.username ||
    !!filters.channel ||
    !!filters.requestId ||
    !!filters.upstreamRequestId

  const hasTypeFilter = logType !== LOG_TYPE_ALL_VALUE
  const hasAdditionalFilters =
    !!filters.model || !!filters.group || hasTypeFilter || hasExpandedFilters

  const expandedFilterCount = [
    filters.token,
    isAdmin ? filters.username : undefined,
    isAdmin ? filters.channel : undefined,
    filters.requestId,
    filters.upstreamRequestId,
  ].filter(Boolean).length
  const sensitiveInputClass = sensitiveVisible
    ? undefined
    : '[-webkit-text-security:disc]'
  const logTypeItems = useMemo(
    () =>
      LOG_TYPE_FILTERS.map((type) => ({
        value: type.value,
        label: t(type.label),
        deprecated: type.deprecated,
      })),
    [t]
  )
  const selectedLogType = logTypeItems.find((type) => type.value === logType)
  const deprecatedTypeDescription = t(
    'Only used to find historical logs. New records are available in Audit Logs.'
  )

  const dateRangeFilter = (
    <LogsFilterField wide>
      <CompactDateTimeRangePicker
        short
        className='h-9 w-auto'
        start={filters.startTime}
        end={filters.endTime}
        onChange={({ start, end }) => {
          handleApply({ ...filters, startTime: start, endTime: end })
        }}
      />
    </LogsFilterField>
  )
  const modelFilter = (
    <LogsFilterField>
      <LogsFilterInput
        placeholder={t('Model Name')}
        value={filters.model || ''}
        onChange={(e) => handleChange('model', e.target.value)}
        onKeyDown={handleKeyDown}
      />
    </LogsFilterField>
  )
  const groupFilter = (
    <LogsFilterField className={sensitiveInputClass}>
      <Combobox
        options={groupOptions}
        allowCustomValue
        aria-label={t('Group')}
        emptyText={t('No group found.')}
        placeholder={t('Group')}
        className='h-8 min-w-0 text-sm leading-5'
        popupClassName={sensitiveInputClass}
        value={filters.group || ''}
        onValueChange={(value) => handleChange('group', value ?? '')}
        onKeyDown={handleKeyDown}
      />
    </LogsFilterField>
  )
  const typeFilter = (
    <LogsFilterField>
      <Select
        items={logTypeItems}
        value={logType}
        onValueChange={(value) => {
          const nextLogType =
            value !== null && isLogTypeValue(value) ? value : LOG_TYPE_ALL_VALUE
          handleApply(filters, nextLogType)
          setDraft((current) => {
            const base =
              current.sourceKey === searchState.sourceKey
                ? current
                : searchState
            return {
              sourceKey: searchState.sourceKey,
              filters: base.filters,
              logType: nextLogType,
            }
          })
        }}
      >
        <SelectTrigger
          aria-label={t('Type')}
          aria-description={
            selectedLogType?.deprecated ? deprecatedTypeDescription : undefined
          }
        >
          <SelectValue className='min-w-0'>
            <span className='truncate'>
              {selectedLogType?.label ?? t('All Types')}
            </span>
            {selectedLogType?.deprecated && (
              <Badge
                variant='secondary'
                className='h-4 px-1.5 text-[10px] font-normal'
                title={deprecatedTypeDescription}
              >
                {t('Deprecated')}
              </Badge>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent
          alignItemWithTrigger={false}
          className='max-w-[calc(100vw-2rem)] min-w-52'
        >
          <SelectGroup>
            {LOG_TYPE_FILTERS.map((type) => (
              <SelectItem
                key={type.value}
                value={type.value}
                className='[&_[data-slot=select-item-text]]:items-center'
                aria-description={
                  type.deprecated ? deprecatedTypeDescription : undefined
                }
              >
                {t(type.label)}
                {type.deprecated && (
                  <Badge
                    variant='secondary'
                    className='h-4 px-1.5 text-[10px] font-normal'
                    title={deprecatedTypeDescription}
                  >
                    {t('Deprecated')}
                  </Badge>
                )}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </LogsFilterField>
  )
  const advancedFilters = (
    <>
      <LogsFilterField>
        <LogsFilterInput
          placeholder={t('Token Name')}
          className={sensitiveInputClass}
          value={filters.token || ''}
          onChange={(e) => handleChange('token', e.target.value)}
          onKeyDown={handleKeyDown}
        />
      </LogsFilterField>
      {isAdmin && (
        <LogsFilterField>
          <LogsFilterInput
            placeholder={t('Username')}
            className={sensitiveInputClass}
            value={filters.username || ''}
            onChange={(e) => handleChange('username', e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </LogsFilterField>
      )}
      {isAdmin && (
        <LogsFilterField>
          <LogsFilterInput
            placeholder={t('Channel ID')}
            value={filters.channel || ''}
            onChange={(e) => handleChange('channel', e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </LogsFilterField>
      )}
      <LogsFilterField>
        <LogsFilterInput
          placeholder={t('Request ID')}
          value={filters.requestId || ''}
          onChange={(e) => handleChange('requestId', e.target.value)}
          onKeyDown={handleKeyDown}
        />
      </LogsFilterField>
      <LogsFilterField>
        <LogsFilterInput
          placeholder={t('Upstream Request ID')}
          value={filters.upstreamRequestId || ''}
          onChange={(e) => handleChange('upstreamRequestId', e.target.value)}
          onKeyDown={handleKeyDown}
        />
      </LogsFilterField>
    </>
  )

  return (
    <>
      <header className='flex flex-wrap items-center justify-between gap-2 pb-1'>
        <div className='flex items-center gap-1'>
          <h1 className='text-[length:var(--page-title-size)] leading-tight font-semibold tracking-tight'>
            {t('Usage Logs')}
          </h1>
          <Button
            variant='ghost'
            size='icon-sm'
            className='text-muted-foreground'
            aria-expanded={expanded}
            aria-label={expanded ? t('Collapse') : t('Expand')}
            title={expanded ? t('Collapse') : t('Expand')}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <ChevronUp /> : <ChevronDown />}
          </Button>
          {!expanded && (
            <Button
              variant='ghost'
              size='icon-sm'
              className='text-muted-foreground'
              aria-label={sensitiveVisible ? t('Hide') : t('Show')}
              onClick={() => setSensitiveVisible(!sensitiveVisible)}
            >
              {sensitiveVisible ? <Eye /> : <EyeOff />}
            </Button>
          )}
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          {dateRangeFilter}
          {canManageScope && (
            <InboxSelect
              label={t('User')}
              value={viewScope}
              options={[
                { value: 'all', label: t('All users') },
                { value: 'self', label: t('Only Mine') },
              ]}
              onChange={setViewScope}
              className='bg-card h-9 text-[13px]'
            />
          )}
          <ExportLogsDialog />
        </div>
      </header>
      {expanded && (
        <div className='mt-3 mb-4'>
          <CommonLogsStats />
        </div>
      )}
      <div className='bg-card flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-t-lg border border-b-0 px-3 sm:px-4 sm:py-0.5'>
        <LogSectionTabs current='common' />
        <div className='flex min-w-0 flex-wrap items-center gap-1.5 max-sm:w-full max-sm:pb-2 sm:gap-2'>
          <div className='flex min-w-0 flex-1 items-center gap-1 max-sm:basis-full sm:w-[17rem]'>
            <InboxSelect<QuickField>
              label={t('Search field')}
              options={quickOptions}
              value={selectedField.value}
              onChange={(field) => {
                if (field === selectedField.value) return
                setQuickField(field)
                handleChange(selectedField.value, undefined)
              }}
              className='max-w-32 shrink-0 data-[size=default]:h-8'
            />
            <div className='relative min-w-20 flex-1'>
              <button
                type='button'
                aria-label={t('Search')}
                aria-busy={fetchingLogs > 0}
                disabled={fetchingLogs > 0}
                className='text-muted-foreground hover:text-foreground absolute inset-y-0 end-0 z-10 grid w-8 place-items-center'
                onClick={() => handleApply()}
              >
                <Search className='size-4' />
              </button>
              <LogsFilterInput
                aria-label={selectedField.label}
                className={
                  ['token', 'username', 'group'].includes(
                    selectedField.value
                  ) && !sensitiveVisible
                    ? 'pe-8 [-webkit-text-security:disc]'
                    : 'pe-8'
                }
                placeholder={
                  selectedField.value === 'model'
                    ? t('Model Name')
                    : t('Search')
                }
                value={filters[selectedField.value] || ''}
                onChange={(event) =>
                  handleChange(selectedField.value, event.target.value)
                }
                onKeyDown={handleKeyDown}
              />
            </div>
          </div>
          {typeFilter}
          <Dialog
            open={filterOpen}
            onOpenChange={(open) => {
              if (!open) setDraft(searchState)
              setFilterOpen(open)
            }}
          >
            <DialogTrigger
              render={
                <Button
                  aria-label={t('Filter')}
                  variant='outline'
                  className='max-sm:px-2'
                />
              }
            >
              <ListFilter />
              <span className='max-sm:hidden'>{t('Filter')}</span>
              {hasExpandedFilters || hasAdditionalFilters
                ? ` (${
                    expandedFilterCount +
                    Number(!!filters.group) +
                    Number(hasTypeFilter) +
                    Number(!!filters.model)
                  })`
                : ''}
            </DialogTrigger>
            <DialogContent className='sm:max-w-xl'>
              <DialogHeader>
                <DialogTitle>{t('Filter')}</DialogTitle>
              </DialogHeader>
              <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
                {modelFilter}
                {groupFilter}
                {advancedFilters}
              </div>
              <DialogFooter className='flex-row justify-end'>
                <Button
                  variant='outline'
                  onClick={() => {
                    handleReset()
                    setFilterOpen(false)
                  }}
                >
                  {t('Reset')}
                </Button>
                <Button
                  disabled={fetchingLogs > 0}
                  onClick={() => handleApply()}
                >
                  {t('Search')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <DataTableViewOptions table={props.table} iconOnly />
          {hasAdditionalFilters && (
            <Button variant='ghost' size='sm' onClick={handleReset}>
              {t('Reset')}
            </Button>
          )}
        </div>
      </div>
    </>
  )
}
