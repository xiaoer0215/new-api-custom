/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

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
import {
  Check,
  ChevronsUpDown,
  Download,
  ListFilter,
  Pause,
  Play,
  Trash2,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { formatTimestampToDate } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import {
  deleteRedemptionBatch,
  exportRedemptionBatch,
  getRedemptionBatches,
  updateRedemptionBatchStatus,
} from '../api'
import { useRedemptions } from './redemptions-provider'

const route = getRouteApi('/_authenticated/redemption-codes/')

export function RedemptionBatchManager() {
  const { t } = useTranslation()
  const { triggerRefresh, refreshTrigger } = useRedemptions()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const batchID = search.batchId ?? ''
  const [exporting, setExporting] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const query = useQuery({
    queryKey: ['redemption-batches', refreshTrigger],
    queryFn: async () =>
      requireServerSuccess(await getRedemptionBatches()).data ?? [],
    staleTime: 30_000,
  })
  const batches = query.data ?? []
  const selected = batches.find((batch) => batch.batch_id === batchID)

  const applyBatch = (value: string) => {
    void navigate({
      search: (previous) => ({
        ...previous,
        batchId: value || undefined,
        page: 1,
      }),
    })
  }

  const handleExport = async () => {
    if (!batchID) return
    setExporting(true)
    try {
      const blob = await exportRedemptionBatch(batchID)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `redemption-batch-${batchID}.csv`
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      toast.error(t('Failed to export redemption batch'))
    } finally {
      setExporting(false)
    }
  }

  const handleBatchStatus = async (status: number) => {
    if (!batchID || !selected) return
    const result = await updateRedemptionBatchStatus({
      batch_id: batchID,
      status,
    })
    if (result.success) {
      toast.success(t('Batch status updated'))
      triggerRefresh()
      await query.refetch()
    } else toast.error(result.message || t('Failed to update batch status'))
  }

  const handleBatchDelete = async () => {
    if (
      !batchID ||
      !selected ||
      !window.confirm(
        t('Delete this batch and all its codes? This cannot be undone.')
      )
    ) {
      return
    }
    const result = await deleteRedemptionBatch(batchID)
    if (result.success) {
      toast.success(t('Batch deleted'))
      triggerRefresh()
      applyBatch('')
      await query.refetch()
    } else toast.error(result.message || t('Failed to delete batch'))
  }

  return (
    <section className='min-w-0 space-y-3 rounded-lg border px-4 py-3'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex min-w-0 items-center gap-2'>
          <ListFilter
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
          <div className='min-w-0'>
            <h3 className='text-sm font-semibold'>{t('Batch management')}</h3>
            <p className='text-muted-foreground text-xs'>
              {t(
                'Group generated codes, review batch status and export a batch.'
              )}
            </p>
          </div>
        </div>
        <div className='flex w-full flex-wrap items-center gap-2 sm:w-auto'>
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger
              render={
                <Button
                  variant='outline'
                  size='sm'
                  className='h-9 w-full min-w-48 justify-between font-normal sm:w-64'
                  aria-label={t('Filter by batch')}
                  aria-expanded={pickerOpen}
                  disabled={query.isPending}
                />
              }
            >
              <span className='truncate'>
                {selected
                  ? `${selected.name} · ${formatTimestampToDate(selected.created_time)} · ${selected.total}`
                  : t('All batches')}
              </span>
              <ChevronsUpDown className='text-muted-foreground size-4 shrink-0' />
            </PopoverTrigger>
            <PopoverContent
              className='w-[min(22rem,calc(100vw-2rem))] p-0'
              align='end'
            >
              <Command>
                <CommandInput placeholder={t('Search batches...')} />
                <CommandList>
                  <CommandEmpty>{t('No batches found.')}</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value={t('All batches')}
                      onSelect={() => {
                        applyBatch('')
                        setPickerOpen(false)
                      }}
                    >
                      <Check
                        className={cn(
                          'size-4',
                          batchID ? 'opacity-0' : 'opacity-100'
                        )}
                      />
                      {t('All batches')}
                    </CommandItem>
                    {batches.map((batch) => (
                      <CommandItem
                        key={batch.batch_id}
                        value={`${batch.name} ${batch.batch_id} ${formatTimestampToDate(batch.created_time)}`}
                        onSelect={() => {
                          applyBatch(batch.batch_id)
                          setPickerOpen(false)
                        }}
                      >
                        <Check
                          className={cn(
                            'size-4',
                            batchID === batch.batch_id
                              ? 'opacity-100'
                              : 'opacity-0'
                          )}
                        />
                        <span className='min-w-0 truncate'>
                          {batch.name} ·{' '}
                          {formatTimestampToDate(batch.created_time)} ·{' '}
                          {batch.total}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          {batchID && (
            <>
              <Button
                tone='info'
                variant='outline'
                size='sm'
                onClick={() => void handleExport()}
                disabled={!selected || exporting}
              >
                <Download aria-hidden='true' />
                {t('Export batch CSV')}
              </Button>
              <Button
                tone='success'
                variant='outline'
                size='sm'
                onClick={() => void handleBatchStatus(1)}
                disabled={!selected}
                title={t('Enable batch')}
              >
                <Play aria-hidden='true' />
                <span className='hidden lg:inline'>{t('Enable')}</span>
              </Button>
              <Button
                tone='warning'
                variant='outline'
                size='sm'
                onClick={() => void handleBatchStatus(2)}
                disabled={!selected}
                title={t('Disable batch')}
              >
                <Pause aria-hidden='true' />
                <span className='hidden lg:inline'>{t('Disable')}</span>
              </Button>
              <Button
                variant='destructive'
                size='icon-sm'
                onClick={() => void handleBatchDelete()}
                disabled={!selected}
                aria-label={t('Delete batch')}
                title={t('Delete batch')}
              >
                <Trash2 aria-hidden='true' />
              </Button>
              <Button
                variant='ghost'
                size='icon-sm'
                onClick={() => applyBatch('')}
                aria-label={t('Clear batch filter')}
              >
                <X aria-hidden='true' />
              </Button>
            </>
          )}
        </div>
      </div>
      {query.isError && (
        <div
          className='text-destructive flex items-center gap-2 text-sm'
          role='alert'
        >
          <span>{t('Failed to load redemption batches')}</span>
          <Button variant='link' size='sm' onClick={() => void query.refetch()}>
            {t('Retry')}
          </Button>
        </div>
      )}
      {selected && (
        <div className='grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-7'>
          <div className='min-w-0'>
            <div className='text-muted-foreground text-xs'>{t('Batch ID')}</div>
            <div
              className='truncate font-mono text-xs'
              title={selected.batch_id}
            >
              {selected.batch_id}
            </div>
          </div>
          <div className='min-w-0'>
            <div className='text-muted-foreground text-xs'>
              {t('Created by')}
            </div>
            <div className='text-sm tabular-nums'>{selected.creator_id}</div>
          </div>
          <div className='min-w-0'>
            <div className='text-muted-foreground text-xs'>
              {t('Batch note')}
            </div>
            <div className='truncate text-sm' title={selected.note}>
              {selected.note || '-'}
            </div>
          </div>
          <BatchCount label={t('Generated')} value={selected.total} />
          <BatchCount label={t('Unused')} value={selected.unused} />
          <BatchCount label={t('Used')} value={selected.used} />
          <BatchCount
            label={t('Disabled / expired')}
            value={selected.disabled + selected.expired}
          />
          <BatchCount label={t('Risk blocked')} value={selected.risk_blocked} />
        </div>
      )}
    </section>
  )
}

function BatchCount(props: { label: string; value: number }) {
  return (
    <div>
      <div className='text-muted-foreground text-xs'>{props.label}</div>
      <div className='text-sm font-semibold tabular-nums'>{props.value}</div>
    </div>
  )
}
