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
import type { ColumnDef } from '@tanstack/react-table'
import { ChevronRight, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { toIntlLocale } from '@/i18n/languages'
import { getUserGroups } from '@/lib/api'
import { formatTimestampToDate } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

import {
  createAutoAvailability,
  getGroupAvailability24h,
  normalizeGroupAvailability,
} from '../api'
import { API_KEY_STATUSES } from '../constants'
import { apiKeyGroupOption } from '../lib/group-option'
import { keyProtection } from '../lib/key-protection'
import type { ApiKey } from '../types'
import { ApiKeyGroupCell } from './api-key-group-cell'
import { ApiKeyQuotaCell } from './api-key-quota-cell'
import {
  ApiKeyActivityCell,
  ApiKeyTimestampCell,
} from './api-key-timestamp-cell'
import {
  ApiKeyCell,
  IpRestrictionsCell,
  ModelLimitsCell,
} from './api-keys-cells'
import { useCompensationTokenIds } from './compensation-token'
import { DataTableRowActions } from './data-table-row-actions'

export function useApiKeysColumns(now: number) {
  const { t, i18n } = useTranslation()
  const { data: groupsResponse } = useQuery({
    queryKey: ['user-groups'],
    refetchOnWindowFocus: false,
    queryFn: async () => requireServerSuccess(await getUserGroups()),
  })
  const { data: availabilityResponse } = useQuery({
    queryKey: ['api-key-group-availability', '24h'],
    refetchOnWindowFocus: false,
    queryFn: getGroupAvailability24h,
    staleTime: 60_000,
    retry: false,
  })
  const groupAvailability = useMemo(() => {
    const stats = availabilityResponse?.data ?? []
    const result = new Map<
      string,
      {
        rate: number
        buckets: Array<{ index: number; status: string; hasData: boolean }>
      }
    >()
    for (const stat of stats) {
      const availability = normalizeGroupAvailability(stat)
      if (!availability) continue
      result.set(stat.group, {
        rate: availability.rate,
        buckets: availability.buckets.map(({ index, status, hasData }) => ({
          index,
          status,
          hasData,
        })),
      })
    }
    result.set('auto', createAutoAvailability(stats))
    return result
  }, [availabilityResponse])
  const groupOptions = useMemo(
    () =>
      Object.entries(groupsResponse?.data ?? {}).map(([name, info]) => ({
        ...apiKeyGroupOption(name, info, i18n.language),
        availability: groupAvailability.get(name),
      })),
    [groupsResponse, groupAvailability, i18n.language]
  )
  const compensationTokenIds = useCompensationTokenIds()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const justNowLabel = t('Just now')
  const groupLabels = useMemo(
    () => new Map(groupOptions.map((g) => [g.value, g.label])),
    [groupOptions]
  )
  const columns = useMemo<ColumnDef<ApiKey>[]>(
    () => [
      {
        id: 'select',
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllPageRowsSelected()}
            indeterminate={table.getIsSomePageRowsSelected()}
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(!!value)
            }
            aria-label={t('Select all')}
            className='border-muted-foreground/50 mx-auto'
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label={t('Select row')}
            className='border-muted-foreground/50 mx-auto'
          />
        ),
        enableSorting: false,
        enableHiding: false,
        size: 36,
        enableResizing: false,
      },
      {
        accessorKey: 'name',
        header: t('Name'),
        cell: ({ row }) => {
          const protection = keyProtection(row.original)
          let statusLabel = t('Needs attention')
          let statusIcon = (
            <ShieldAlert className='size-4' strokeWidth={2.25} aria-hidden />
          )
          let statusColor =
            'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'

          if (protection !== 'red') {
            statusLabel = t('Protected')
            statusIcon = (
              <ShieldCheck className='size-4' strokeWidth={2.25} aria-hidden />
            )
          }
          if (protection === 'green') {
            statusColor =
              'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
          } else if (protection === 'amber') {
            statusColor =
              'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
          }

          return (
            <div className='flex min-w-0 items-center justify-center gap-1.5'>
              <Dialog>
                <DialogTrigger
                  className='hover:text-primary inline-flex min-w-0 items-center text-start font-medium hover:underline'
                  title={row.original.name}
                  aria-label={`${t('View details')} · ${row.original.name}`}
                >
                  <span className='truncate'>{row.original.name}</span>
                  <ChevronRight className='text-muted-foreground size-3.5 shrink-0 @min-[1130px]/keys:hidden' />
                </DialogTrigger>
                <DialogContent className='sm:max-w-sm'>
                  <DialogHeader>
                    <DialogTitle className='[overflow-wrap:anywhere]'>
                      {row.original.name}
                    </DialogTitle>
                  </DialogHeader>
                  <div className='grid gap-3 text-[13px]'>
                    <div className='flex items-center justify-between gap-3'>
                      <span className='text-muted-foreground'>
                        {t('Status')}
                      </span>
                      <span>
                        {t(
                          API_KEY_STATUSES[row.original.status]?.label ??
                            'Unknown'
                        )}
                      </span>
                    </div>
                    <ApiKeyActivityCell apiKey={row.original} now={now} />
                    <div className='flex items-center justify-between gap-3'>
                      <span className='text-muted-foreground'>
                        {t('Expires')}
                      </span>
                      {row.original.expired_time === -1 ? (
                        t('Never')
                      ) : (
                        <ApiKeyTimestampCell
                          timestamp={row.original.expired_time}
                          now={now}
                          locale={locale}
                          justNowLabel={justNowLabel}
                        />
                      )}
                    </div>
                    <div className='grid justify-items-start gap-3 border-t pt-3'>
                      <ModelLimitsCell
                        apiKey={row.original}
                        detailsTrigger='click'
                      />
                      <IpRestrictionsCell
                        apiKey={row.original}
                        detailsTrigger='click'
                      />
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
              <span
                role='img'
                aria-label={statusLabel}
                title={statusLabel}
                className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full ${statusColor}`}
              >
                {statusIcon}
              </span>
            </div>
          )
        },
        size: 148,
        meta: { mobileTitle: true },
      },
      {
        id: 'key',
        accessorKey: 'key',
        header: t('Key'),
        cell: ({ row }) => <ApiKeyCell apiKey={row.original} />,
        enableSorting: false,
        size: 156,
      },
      {
        accessorKey: 'group',
        header: i18n.language.startsWith('zh') ? t('Key group') : t('Group'),
        cell: ({ row }) => {
          const apiKey = row.original
          const group = row.getValue('group') as string
          const option = groupOptions.find((item) => item.value === group)
          return (
            <ApiKeyGroupCell
              group={group}
              apiKey={apiKey}
              groupOptions={groupOptions}
              ratio={option?.ratio}
              displayName={option?.label}
              models={option?.models}
              crossGroupRetry={apiKey.cross_group_retry}
              locked={compensationTokenIds.has(apiKey.id)}
            />
          )
        },
        size: 224,
        meta: { mobileHidden: true },
      },
      {
        id: 'quota',
        accessorKey: 'remain_quota',
        header: t('Remaining key quota'),
        cell: ({ row }) => <ApiKeyQuotaCell apiKey={row.original} now={now} />,
        size: 142,
        minSize: 116,
      },
      {
        id: 'allow_ips',
        accessorKey: 'allow_ips',
        header: t('IP Restriction'),
        cell: ({ row }) => <IpRestrictionsCell apiKey={row.original} />,
        enableSorting: false,
        size: 92,
        meta: { mobileHidden: true },
      },
      {
        id: 'activity_time',
        accessorKey: 'accessed_time',
        header: t('Recently used'),
        cell: ({ row }) => (
          <ApiKeyTimestampCell
            timestamp={row.original.accessed_time}
            now={now}
            locale={locale}
            justNowLabel={justNowLabel}
            className='text-muted-foreground tabular-nums'
          />
        ),
        size: 114,
        meta: { mobileHidden: true },
      },
      {
        accessorKey: 'expired_time',
        header: t('Expires at'),
        cell: ({ row }) => {
          const expiredTime = row.original.expired_time
          if (expiredTime === -1) {
            return (
              <span className='text-muted-foreground'>{t('No expiry')}</span>
            )
          }
          const date = formatTimestampToDate(expiredTime)
          return (
            <time
              title={date}
              className={
                expiredTime * 1000 <= now
                  ? 'text-destructive'
                  : 'text-muted-foreground tabular-nums'
              }
            >
              {date.slice(0, 10)}
            </time>
          )
        },
        size: 110,
        meta: { mobileHidden: true },
      },
      {
        id: 'actions',
        header: () => t('Actions'),
        size: 140,
        cell: ({ row }) => <DataTableRowActions row={row} />,
        meta: { pinned: 'right' as const },
      },
    ],
    [
      t,
      now,
      groupOptions,
      compensationTokenIds,
      locale,
      i18n.language,
      justNowLabel,
    ]
  )
  return { columns, groupLabels }
}
