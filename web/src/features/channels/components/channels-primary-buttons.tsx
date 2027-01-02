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
import { useQueryClient } from '@tanstack/react-query'
import {
  Plus,
  MoreHorizontal,
  Settings2,
  Trash2,
  Tags,
  TestTube,
  DollarSign,
  ScanSearch,
  ListChecks,
  List,
  RefreshCw,
  ArrowUpFromLine,
  Boxes,
  Network,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { QualitySettings } from '@/features/channel-monitor/quality-settings'
import { NodeSyncIndicator } from '@/features/system-info/components/node-sync-indicator'
import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { useAuthStore } from '@/stores/auth-store'

import {
  handleDeleteAllDisabled,
  handleFixAbilities,
  handleDetectBalanceMethods,
  handleTestAllChannels,
  handleUpdateAllBalances,
} from '../lib'
import { useChannels } from './channels-provider'

export function ChannelsViewControls() {
  const { t } = useTranslation()
  const {
    setPriorityActionContainer,
    grouping,
    setGrouping,
    batchMode,
    setBatchMode,
  } = useChannels()

  return (
    <div className='flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2'>
      <ToggleGroup
        aria-label={t('Group by')}
        value={[grouping]}
        onValueChange={([next]) => {
          if (next === 'all' || next === 'upstream' || next === 'tag') {
            setGrouping(next)
          }
        }}
        size='sm'
        spacing={1}
        className='bg-muted max-w-full rounded-md p-0.5 max-sm:w-full'
      >
        {[
          { value: 'all', label: t('All channels'), icon: List },
          { value: 'upstream', label: t('Group by upstream'), icon: Network },
          { value: 'tag', label: t('Tag Mode'), icon: Tags },
        ].map(({ value, label, icon: Icon }) => (
          <ToggleGroupItem
            key={value}
            value={value}
            className='text-muted-foreground aria-pressed:bg-card aria-pressed:text-primary h-auto min-h-7 min-w-0 flex-1 shrink gap-1.5 rounded-sm px-3 py-1 text-center leading-4 whitespace-normal aria-pressed:shadow-xs max-sm:min-h-8 max-sm:px-1.5 max-sm:text-xs sm:flex-auto sm:whitespace-nowrap'
          >
            <Icon aria-hidden className='size-3.5 max-sm:hidden' />
            <span>{label}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className='flex min-w-0 items-center justify-between gap-2 max-sm:w-full sm:gap-3'>
        <div
          ref={setPriorityActionContainer}
          className='flex min-w-0 flex-wrap items-center gap-2 empty:hidden'
        />
        <div className='flex h-6 shrink-0 items-center gap-2 pe-1 sm:border-s sm:ps-3'>
          <Label
            htmlFor='channel-batch-mode'
            title={t('Batch Operations')}
            className='cursor-pointer gap-1.5 text-[0.8125rem]'
          >
            <ListChecks aria-hidden className='text-muted-foreground size-4' />
            <span className='max-sm:sr-only'>{t('Batch Operations')}</span>
          </Label>
          <Switch
            id='channel-batch-mode'
            checked={batchMode}
            onCheckedChange={setBatchMode}
          />
        </div>
      </div>
    </div>
  )
}

export function ChannelsPrimaryButtons() {
  const { t } = useTranslation()
  const { setOpen, setCurrentRow, upstream } = useChannels()
  const queryClient = useQueryClient()
  const [detectingBalances, setDetectingBalances] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [showConsistencyDialog, setShowConsistencyDialog] = useState(false)
  const [isRepairingConsistency, setIsRepairingConsistency] = useState(false)
  const currentUser = useAuthStore((s) => s.auth.user)
  const canEditSensitive = hasPermission(
    currentUser,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.SENSITIVE_WRITE
  )

  return (
    <>
      <div
        data-channel-actions
        className='flex flex-wrap items-center justify-end gap-2'
      >
        <div className='empty:hidden max-lg:[&_button]:size-8 max-lg:[&_button]:px-0 max-lg:[&_button>span.contents]:sr-only max-lg:[&_button>span.contents]:block'>
          <NodeSyncIndicator topics={['channels']} />
        </div>
        {canEditSensitive && (
          <div
            title={t('Quality test settings')}
            className='max-sm:[&_button]:size-8 max-sm:[&_button]:px-0 max-sm:[&_button>span.contents]:sr-only max-sm:[&_button>span.contents]:block'
          >
            <QualitySettings />
          </div>
        )}
        <Button
          variant='outline'
          size='sm'
          className='hidden h-8 lg:inline-flex'
          onClick={() => setOpen('model-maintenance')}
        >
          <Settings2 className='h-4 w-4' />
          {t('Model maintenance')}
        </Button>
        <Button
          tone='warning'
          variant='outline'
          size='sm'
          className='hidden h-8 lg:inline-flex'
          onClick={() => setOpen('model-offline')}
        >
          <Boxes className='h-4 w-4' />
          {t('Model offlining')}
        </Button>

        <Tooltip>
          <TooltipTrigger render={<span className='inline-flex' />}>
            <Button
              onClick={() => {
                if (!canEditSensitive) return
                setCurrentRow(null)
                setOpen('create-channel')
              }}
              size='sm'
              className='h-8'
              disabled={!canEditSensitive}
            >
              <Plus className='h-4 w-4' />
              <span className='max-sm:hidden'>{t('Create Channel')}</span>
              <span className='sm:hidden'>{t('Create')}</span>
            </Button>
          </TooltipTrigger>
          {!canEditSensitive && (
            <TooltipContent>
              {t('No permission to perform this action')}
            </TooltipContent>
          )}
        </Tooltip>

        {/* More Actions */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant='outline'
                size='icon'
                aria-label={t('More actions')}
              />
            }
          >
            <MoreHorizontal className='h-4 w-4' />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end' className='w-56'>
            <DropdownMenuItem
              className='lg:hidden'
              onClick={() => setOpen('model-maintenance')}
            >
              {t('Model maintenance')}
              <DropdownMenuShortcut>
                <Settings2 />
              </DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem
              variant='warning'
              className='lg:hidden'
              onClick={() => setOpen('model-offline')}
            >
              {t('Model offlining')}
              <DropdownMenuShortcut>
                <Boxes />
              </DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuSeparator className='lg:hidden' />

            <DropdownMenuItem
              variant='violet'
              onClick={() => {
                handleTestAllChannels(queryClient)
              }}
            >
              {t('Test All Channels')}
              <DropdownMenuShortcut>
                <TestTube className='h-4 w-4' />
              </DropdownMenuShortcut>
            </DropdownMenuItem>

            <DropdownMenuItem
              variant='info'
              onClick={() => {
                handleUpdateAllBalances(queryClient)
              }}
            >
              {t('Update All Balances')}
              <DropdownMenuShortcut>
                <DollarSign className='h-4 w-4' />
              </DropdownMenuShortcut>
            </DropdownMenuItem>

            {canEditSensitive && (
              <DropdownMenuItem
                variant='violet'
                disabled={detectingBalances}
                onClick={async () => {
                  setDetectingBalances(true)
                  try {
                    await handleDetectBalanceMethods(queryClient)
                  } finally {
                    setDetectingBalances(false)
                  }
                }}
              >
                {t('Auto-detect balance query methods')}
                <DropdownMenuShortcut>
                  <ScanSearch className='h-4 w-4' />
                </DropdownMenuShortcut>
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator />

            <DropdownMenuItem
              variant='violet'
              onClick={() => setOpen('unified-model-sync')}
            >
              <Boxes className='mr-2 h-4 w-4' />
              {t('Unified Model Sync')}
            </DropdownMenuItem>

            <DropdownMenuItem
              variant='violet'
              onClick={() => upstream.detectAllUpdates()}
              disabled={upstream.detectAllLoading}
            >
              {t('Detect All Upstream Updates')}
              <DropdownMenuShortcut>
                <RefreshCw className='h-4 w-4' />
              </DropdownMenuShortcut>
            </DropdownMenuItem>

            <DropdownMenuItem
              variant='info'
              onClick={() => upstream.applyAllUpdates()}
              disabled={upstream.applyAllLoading}
            >
              {t('Apply All Upstream Updates')}
              <DropdownMenuShortcut>
                <ArrowUpFromLine className='h-4 w-4' />
              </DropdownMenuShortcut>
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuItem
              variant='info'
              onSelect={(e) => {
                e.preventDefault()
                setShowConsistencyDialog(true)
              }}
            >
              {t('Repair Channel Consistency')}
              <DropdownMenuShortcut>
                <Settings2 className='h-4 w-4' />
              </DropdownMenuShortcut>
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuItem
              variant='destructive'
              onSelect={(e) => {
                e.preventDefault()
                if (!canEditSensitive) return
                setShowDeleteDialog(true)
              }}
              disabled={!canEditSensitive}
            >
              {t('Delete All Disabled')}
              <DropdownMenuShortcut>
                <Trash2 className='h-4 w-4' />
              </DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ConfirmDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        title={t('Delete All Disabled Channels?')}
        desc={t(
          'This will permanently delete all manually and automatically disabled channels. This action cannot be undone.'
        )}
        destructive
        handleConfirm={() => {
          if (!canEditSensitive) return
          handleDeleteAllDisabled(queryClient, (_count) => {
            // eslint-disable-next-line no-console
            console.log(`Deleted ${_count} channels`)
          })
          setShowDeleteDialog(false)
        }}
      />
      <ConfirmDialog
        open={showConsistencyDialog}
        onOpenChange={setShowConsistencyDialog}
        title={t('Repair channel consistency?')}
        desc={t(
          'This will rebuild the channel routing index from every channel configuration, including supported models, groups, priorities, and weights. Routing may be briefly incomplete while the rebuild is running. Continue?'
        )}
        confirmText={t('Repair')}
        isLoading={isRepairingConsistency}
        handleConfirm={async () => {
          setIsRepairingConsistency(true)
          try {
            await handleFixAbilities(queryClient, (_result) => {
              // eslint-disable-next-line no-console
              console.log('Repair channel consistency result:', _result)
            })
            setShowConsistencyDialog(false)
          } finally {
            setIsRepairingConsistency(false)
          }
        }}
      />
    </>
  )
}
