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
import type { Table } from '@tanstack/react-table'
import { Copy, Trash2, Loader2 } from 'lucide-react'
import { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { copyToClipboard } from '@/lib/copy-to-clipboard'

import { updateApiKeyStatus } from '../api'
import { API_KEY_STATUS } from '../constants'
import type { ApiKey } from '../types'
import { ApiKeysMultiDeleteDialog } from './api-keys-multi-delete-dialog'
import { useApiKeys } from './api-keys-provider'

type DataTableBulkActionsProps<TData> = {
  table: Table<TData>
}

export function DataTableBulkActions<TData>({
  table,
}: DataTableBulkActionsProps<TData>) {
  const { t } = useTranslation()
  const { resolveRealKeysBatch, triggerRefresh } = useApiKeys()
  const [updating, setUpdating] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [isCopying, setIsCopying] = useState(false)
  const selectedRows = table.getFilteredSelectedRowModel().rows

  const handleBatchCopy = useCallback(async () => {
    if (selectedRows.length === 0) return

    setIsCopying(true)
    try {
      const ids = selectedRows.map((row) => (row.original as ApiKey).id)
      const keysMap = await resolveRealKeysBatch(ids)

      const lines: string[] = []
      for (const row of selectedRows) {
        const apiKey = row.original as ApiKey
        const realKey = keysMap[apiKey.id]
        if (realKey) {
          lines.push(`${apiKey.name}\t${realKey}`)
        }
      }

      if (lines.length > 0) {
        const ok = await copyToClipboard(lines.join('\n'))
        if (ok) {
          toast.success(t('Copied {{count}} key(s)', { count: lines.length }))
        } else {
          toast.error(t('Failed to copy keys'))
        }
      }
    } catch {
      toast.error(t('Failed to copy keys'))
    } finally {
      setIsCopying(false)
    }
  }, [selectedRows, resolveRealKeysBatch, t])

  if (!selectedRows.length) return null

  const updateSelected = async (status: number) => {
    setUpdating(true)
    const failed: Record<string, boolean> = {}
    try {
      // Avoid firing an entire page of requests at once. Keep failures selected.
      for (const row of selectedRows) {
        const key = row.original as ApiKey
        if (key.status === status) continue
        try {
          const result = await updateApiKeyStatus(key.id, status)
          if (!result.success) failed[row.id] = true
        } catch {
          failed[row.id] = true
        }
      }
      table.setRowSelection(failed)
      if (Object.keys(failed).length) {
        toast.error(t('Failed to update API key status'))
      } else toast.success(t('Batch status updated'))
      triggerRefresh()
    } finally {
      setUpdating(false)
    }
  }
  const label = t('Selected {{count}}', { count: selectedRows.length })
  return (
    <>
      <div
        role='group'
        aria-label={label}
        aria-busy={updating}
        className='flex flex-wrap items-center gap-1 border-t px-3 py-2 text-[13px] sm:px-4'
      >
        <strong aria-live='polite' className='text-primary me-auto'>
          {label}
        </strong>
        <Button
          tone='success'
          size='sm'
          variant='ghost'
          disabled={updating || isCopying}
          onClick={() => void updateSelected(API_KEY_STATUS.ENABLED)}
        >
          {t('Enable')}
        </Button>
        <Button
          tone='warning'
          size='sm'
          variant='ghost'
          disabled={updating || isCopying}
          onClick={() => void updateSelected(API_KEY_STATUS.DISABLED)}
        >
          {t('Disable')}
        </Button>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant='outline'
                size='icon'
                className='size-8'
                onClick={handleBatchCopy}
                disabled={isCopying || updating}
                aria-label={t('Copy selected keys')}
              />
            }
          >
            {isCopying ? (
              <Loader2 className='size-4 animate-spin' />
            ) : (
              <Copy className='size-4' />
            )}
          </TooltipTrigger>
          <TooltipContent>
            <p>{t('Copy selected keys')}</p>
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant='destructive'
                disabled={updating || isCopying}
                size='icon'
                onClick={() => setShowDeleteConfirm(true)}
                className='size-8'
                aria-label={t('Delete selected API keys')}
              />
            }
          >
            <Trash2 />
            <span className='sr-only'>{t('Delete selected API keys')}</span>
          </TooltipTrigger>
          <TooltipContent>
            <p>{t('Delete selected API keys')}</p>
          </TooltipContent>
        </Tooltip>
        <Button
          variant='ghost'
          size='sm'
          disabled={updating || isCopying}
          onClick={() => table.resetRowSelection(true)}
        >
          {t('Cancel')}
        </Button>
      </div>

      <ApiKeysMultiDeleteDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        table={table}
      />
    </>
  )
}
