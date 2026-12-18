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
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { flexRender, type Table as TanstackTable } from '@tanstack/react-table'
import { Database } from 'lucide-react'
import { useEffect, useMemo, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { collectInboxItems } from '@/components/console/inbox-pages'
import {
  DISABLED_ROW_MOBILE,
  DataTablePage,
  useDataTable,
} from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { useTableUrlState } from '@/hooks/use-table-url-state'
import { createServerError } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { getApiKeys, searchApiKeys } from '../api'
import { API_KEY_STATUS, ERROR_MESSAGES } from '../constants'
import { keySearchFilter } from '../lib/key-search'
import type { ApiKey } from '../types'
import { ApiKeyQuotaCell } from './api-key-quota-cell'
import { ApiKeyActivityCell } from './api-key-timestamp-cell'
import {
  ApiKeyCell,
  ModelLimitsCell,
  IpRestrictionsCell,
} from './api-keys-cells'
import { useApiKeysColumns } from './api-keys-columns'
import { useApiKeys } from './api-keys-provider'
import { DataTableBulkActions } from './data-table-bulk-actions'
import {
  ApiKeyStatusAction,
  DataTableRowActions,
} from './data-table-row-actions'
import { KeyListToolbar } from './key-list-toolbar'

const route = getRouteApi('/_authenticated/keys/')
const API_KEYS_COLUMN_VISIBILITY_STORAGE_KEY = 'api-keys:column-visibility'
const API_KEYS_MOBILE_SKELETON_IDS = Array.from(
  { length: 5 },
  (_, index) => `api-key-mobile-skeleton-${index + 1}`
)

function isDisabledApiKeyRow(apiKey: ApiKey) {
  return apiKey.status !== API_KEY_STATUS.ENABLED
}

function ApiKeysMobileSkeleton() {
  return (
    <div className='min-w-0 space-y-3'>
      {API_KEYS_MOBILE_SKELETON_IDS.map((id) => (
        <div
          key={id}
          className='border-border/60 bg-card space-y-2 rounded-md border p-3.5'
        >
          <div className='flex items-center justify-between'>
            <Skeleton className='h-4 w-32' />
            <Skeleton className='h-5 w-16 rounded-md' />
          </div>
          <div className='flex items-center justify-between gap-3'>
            <Skeleton className='h-7 w-44' />
            <Skeleton className='h-8 w-16' />
          </div>
          <Skeleton className='h-3 w-28' />
        </div>
      ))}
    </div>
  )
}

function ApiKeysMobileList({
  table,
  isLoading,
  now,
  emptyDescription,
}: {
  table: TanstackTable<ApiKey>
  emptyDescription: string
  isLoading: boolean
  now: number
}) {
  const { t } = useTranslation()
  const rows = table.getRowModel().rows

  if (isLoading) return <ApiKeysMobileSkeleton />

  if (!rows.length) {
    return (
      <div className='rounded-lg border p-8'>
        <Empty className='border-none p-0'>
          <EmptyHeader>
            <EmptyMedia variant='icon'>
              <Database className='size-6' />
            </EmptyMedia>
            <EmptyTitle>{t('No API Keys Found')}</EmptyTitle>
            <EmptyDescription>{emptyDescription}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    )
  }

  return (
    <div className='min-w-0 space-y-3'>
      {rows.map((row) => {
        const apiKey = row.original
        const groupCell = row
          .getVisibleCells()
          .find((cell) => cell.column.id === 'group')
        const expiryCell = row
          .getAllCells()
          .find((cell) => cell.column.id === 'expired_time')

        return (
          <div
            key={row.id}
            className={cn(
              'border-border/80 bg-card min-w-0 space-y-3 rounded-md border p-3 text-xs leading-4',
              isDisabledApiKeyRow(apiKey) && DISABLED_ROW_MOBILE
            )}
          >
            <div className='flex min-w-0 items-center gap-2.5'>
              <Checkbox
                checked={row.getIsSelected()}
                onCheckedChange={(value) => row.toggleSelected(!!value)}
                aria-label={t('Select row')}
                className='shrink-0'
              />
              <div className='min-w-0 flex-1 text-sm leading-5 font-semibold [overflow-wrap:anywhere]'>
                {apiKey.name}
              </div>
              <ApiKeyStatusAction apiKey={apiKey} />
            </div>

            <div className='bg-muted/50 flex min-w-0 flex-wrap items-center justify-between gap-x-1 gap-y-1 rounded-md py-1 ps-2.5 pe-1 [&_button]:min-h-8 [&_button]:min-w-8'>
              <ApiKeyCell apiKey={apiKey} />
              <div className='ms-auto'>
                <DataTableRowActions row={row} mobile />
              </div>
            </div>

            <div className='min-w-0 space-y-3'>
              {groupCell && (
                <div className='[&_button.api-key-group-palette]:bg-card min-w-0 [&_button.api-key-group-palette]:max-w-none'>
                  {flexRender(
                    groupCell.column.columnDef.cell,
                    groupCell.getContext()
                  )}
                </div>
              )}
              <ApiKeyQuotaCell apiKey={apiKey} now={now} variant='card' />
            </div>

            <div className='grid min-w-0 grid-cols-2 items-center gap-2'>
              <ModelLimitsCell apiKey={apiKey} detailsTrigger='click' />
              <IpRestrictionsCell apiKey={apiKey} detailsTrigger='click' />
            </div>

            <div className='grid grid-cols-3 items-start gap-2 border-t pt-2.5 [overflow-wrap:anywhere]'>
              <div className='col-span-2 min-w-0'>
                <ApiKeyActivityCell
                  apiKey={apiKey}
                  now={now}
                  layout='columns'
                />
              </div>
              <div className='min-w-0 space-y-1 [&_[data-slot=status-badge]]:max-w-full [&_[data-slot=status-badge]]:text-xs [&_[data-slot=status-badge]]:font-normal'>
                <div className='text-muted-foreground'>{t('Expires')}</div>
                {expiryCell &&
                  flexRender(
                    expiryCell.column.columnDef.cell,
                    expiryCell.getContext()
                  )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function ApiKeysTable() {
  const { t } = useTranslation()
  const { refreshTrigger } = useApiKeys()
  const [now, setNow] = useState(() => Date.now())
  const { columns, groupLabels } = useApiKeysColumns(now)

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNow(Date.now())
    }, 30_000)

    return () => window.clearInterval(intervalId)
  }, [])

  const search = route.useSearch()
  const navigate = route.useNavigate()
  const userId = useAuthStore((s) => s.auth.user?.id)
  const { pagination, onPaginationChange, ensurePageInRange } =
    useTableUrlState({
      search,
      navigate,
      pagination: { defaultPage: 1, defaultPageSize: 20 },
    })
  const [keyword, setKeyword] = useState(search.filter || '')
  // A per-mount reference keeps full key searches out of route and query keys.
  const instance = useId()
  const [lookup, setLookup] = useState({ token: '', sequence: 0 })
  const token = lookup.token
  const lookupId = token ? `${instance}-${lookup.sequence}` : null
  const status = search.status?.[0] || ''
  const group = search.keyGroup || ''
  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['keys', userId, refreshTrigger, lookupId],
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: token ? 0 : undefined,
    queryFn: ({ signal }) =>
      collectInboxItems(async (p, size) => {
        const result = token
          ? await searchApiKeys({ token, p, size })
          : await getApiKeys({ p, size })
        if (!result.success) {
          throw createServerError(result, t(ERROR_MESSAGES.LOAD_FAILED))
        }
        return {
          items: result.data?.items || [],
          total: result.data?.total || 0,
        }
      }, signal),
    placeholderData: (previous, query) =>
      query && query.queryKey[1] === userId && query.queryKey[3] === lookupId
        ? previous
        : undefined,
  })
  const rows = useMemo(() => {
    const matches = keySearchFilter(keyword, groupLabels)
    return (data || []).filter(
      (k) =>
        (!group || k.group === group) &&
        (!status || String(k.status) === status) &&
        matches(k)
    )
  }, [data, keyword, group, status, groupLabels])
  const { table } = useDataTable({
    data: rows,
    columns,
    enableRowSelection: true,
    getRowId: (row) => String(row.id),
    columnVisibilityStorageKey: API_KEYS_COLUMN_VISIBILITY_STORAGE_KEY,
    pagination,
    onPaginationChange,
    manualPagination: false,
    autoResetPageIndex: false,
    totalCount: rows.length,
    ensurePageInRange: isLoading ? undefined : ensurePageInRange,
  })
  useEffect(() => {
    const visible = new Set(table.getRowModel().rows.map((row) => row.id))
    const selected = table.getState().rowSelection
    if (Object.keys(selected).some((id) => !visible.has(id))) {
      table.setRowSelection(
        Object.fromEntries(
          Object.entries(selected).filter(([id]) => visible.has(id))
        )
      )
    }
  }, [rows, table, pagination.pageIndex, pagination.pageSize])
  const columnVisibility = table.getState().columnVisibility
  useEffect(() => {
    // Restore the dates hidden by the previous default when adopting the combined time column.
    if (
      columnVisibility.activity_time === undefined &&
      columnVisibility.created_time === false &&
      columnVisibility.accessed_time === false &&
      columnVisibility.expired_time === false
    ) {
      table.setColumnVisibility((previous) => ({
        ...previous,
        activity_time: true,
        expired_time: true,
      }))
    }
  }, [columnVisibility, table])

  const emptyDescription =
    keyword || token || group || status
      ? t('No records found. Try adjusting your filters.')
      : t('No API keys available. Create your first API key to get started.')

  return (
    <DataTablePage
      fixedHeight={false}
      paginationInFooter={false}
      table={table}
      columns={columns}
      isLoading={isLoading}
      isFetching={isFetching}
      emptyTitle={isError ? t('Error') : t('No API Keys Found')}
      emptyDescription={
        isError
          ? t(token ? ERROR_MESSAGES.SEARCH_FAILED : ERROR_MESSAGES.LOAD_FAILED)
          : emptyDescription
      }
      skeletonKeyPrefix='api-keys-skeleton'
      className='bg-card shrink-0 space-y-0 overflow-hidden rounded-lg border sm:space-y-0 max-md:[&>div:last-child]:px-3 max-md:[&>div:last-child]:pb-2'
      tableClassName='console-table key-table rounded-none border-x-0 border-b-0 [&_td]:py-3 [&_td]:text-[13px] [&_td]:text-center [&_td.sticky>div]:justify-center [&_td.sticky]:bg-card [&_td.sticky]:bg-[var(--key-row-background,var(--card))] @max-[1080px]/keys:[&_td]:px-1.5 @max-[1080px]/keys:[&_th]:px-1.5'
      getColumnClassName={(id) =>
        (
          ({
            select: 'w-9 min-w-9 max-w-9 px-0',
            name: 'max-w-44 min-w-24',
            key: 'min-w-28',
            group: 'min-w-48 max-w-72 @max-[1100px]/keys:max-w-60',
            quota: 'min-w-32 max-w-48',
            activity_time: '@max-[1130px]/keys:hidden',
            expired_time: '@max-[1130px]/keys:hidden',
            allow_ips: '@max-[1130px]/keys:hidden',
            actions: 'w-px min-w-32',
          }) as Record<string, string>
        )[id] || ''
      }
      toolbar={
        <>
          <KeyListToolbar
            table={table}
            refreshing={isFetching}
            onRefresh={() => void refetch()}
            rows={data || []}
            groupLabels={groupLabels}
            status={status}
            group={group}
            search={keyword}
            activeToken={!!token}
            onSearch={(value) => {
              setKeyword(value)
              if (pagination.pageIndex) {
                onPaginationChange({ ...pagination, pageIndex: 0 })
              }
            }}
            onToken={(value) => {
              setLookup((prev) => ({
                token: value.trim(),
                sequence: prev.sequence + 1,
              }))
              if (pagination.pageIndex) {
                onPaginationChange({ ...pagination, pageIndex: 0 })
              }
            }}
            onStatus={(value) =>
              void navigate({
                search: (prev) => ({
                  ...prev,
                  status: value ? [value as '1'] : undefined,
                  page: undefined,
                }),
              })
            }
            onGroup={(value) =>
              void navigate({
                search: (prev) => ({
                  ...prev,
                  keyGroup: value || undefined,
                  page: undefined,
                }),
              })
            }
          />
          <DataTableBulkActions table={table} />
          {isError && (
            <div
              role='alert'
              className='text-destructive flex items-center justify-center gap-2 p-3 text-sm'
            >
              {t(
                token
                  ? ERROR_MESSAGES.SEARCH_FAILED
                  : ERROR_MESSAGES.LOAD_FAILED
              )}
              <Button
                disabled={isFetching}
                size='sm'
                variant='outline'
                onClick={() => void refetch()}
              >
                {t('Retry')}
              </Button>
            </div>
          )}
        </>
      }
      mobile={
        <ApiKeysMobileList
          table={table}
          isLoading={isLoading}
          now={now}
          emptyDescription={isError ? t('Error') : emptyDescription}
        />
      }
      getRowClassName={(row) =>
        isDisabledApiKeyRow(row.original)
          ? '[--key-row-background:color-mix(in_srgb,var(--muted)_45%,var(--card))] bg-[var(--key-row-background)] hover:[--key-row-background:var(--muted)]'
          : undefined
      }
    />
  )
}
