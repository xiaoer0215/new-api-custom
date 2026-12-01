import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { getChannelModelInventory, offlineChannelModels } from '../../api'
import { CHANNEL_TYPES } from '../../constants'
import { previewModelOffline } from '../../model-maintenance-api'
import { ModelOfflineImpact } from './model-change-preview'

const pageSize = 50

export function ModelOfflineDialog(props: { onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const currentUser = useAuthStore((state) => state.auth.user)
  const canWrite = hasPermission(
    currentUser,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.WRITE
  )
  const [search, setSearch] = useState('')
  const [type, setType] = useState('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [page, setPage] = useState(0)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [failure, setFailure] = useState('')
  const [blockSync, setBlockSync] = useState(true)
  const inventory = useQuery({
    queryKey: ['channel-model-inventory'],
    queryFn: getChannelModelInventory,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  })
  const channels = inventory.data?.channels
  const models = useMemo(() => {
    const result = new Map<string, NonNullable<typeof channels>>()
    for (const channel of channels || []) {
      for (const name of new Set(
        channel.models
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean)
      )) {
        const entries = result.get(name) || []
        entries.push(channel)
        result.set(name, entries)
      }
    }
    return Array.from(result, ([name, entries]) => ({
      name,
      channels: entries,
    })).sort((a, b) => a.name.localeCompare(b.name))
  }, [channels])
  const channelTypes = useMemo(
    () =>
      [...new Set((channels || []).map((channel) => channel.type))].sort(
        (a, b) => a - b
      ),
    [channels]
  )
  const typeName = (value: number) =>
    t(CHANNEL_TYPES[value as keyof typeof CHANNEL_TYPES] || 'Unknown')
  const filtered = models.filter((model) => {
    if (selectedOnly && !selected.has(model.name)) return false
    const matchingChannels = model.channels.filter(
      (channel) => type === 'all' || String(channel.type) === type
    )
    if (!matchingChannels.length) return false
    const needle = search.trim().toLowerCase()
    return (
      model.name.toLowerCase().includes(needle) ||
      matchingChannels.some((channel) =>
        [
          channel.name,
          channel.group,
          channel.tag || '',
          String(channel.id),
          typeName(channel.type),
        ].some((value) => value.toLowerCase().includes(needle))
      )
    )
  })
  const selectedModels = models.filter((model) => selected.has(model.name))
  const impact = useQuery({
    queryKey: [
      'channel-model-impact',
      [...selected].sort(),
      inventory.data?.revision,
    ],
    queryFn: () => previewModelOffline([...selected].sort()),
    enabled: confirmOpen && selected.size > 0,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  })
  const affected = (channels || []).filter((channel) =>
    channel.models.split(',').some((name) => selected.has(name.trim()))
  )
  const emptyCount = affected.filter((channel) =>
    channel.models
      .split(',')
      .every((name) => !name.trim() || selected.has(name.trim()))
  ).length
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const currentPage = Math.min(page, lastPage)
  const visible = filtered.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize
  )
  const mutation = useMutation({
    mutationFn: offlineChannelModels,
    retry: false,
    onSuccess: (result) => {
      toast.success(
        t('Removed {{models}} model(s) from {{channels}} channel(s).', {
          models: result.removed_count,
          channels: result.channel_ids.length,
        })
      )
      setConfirmOpen(false)
      setSelected(new Set())
      setFailure('')
      void inventory.refetch()
      for (const key of [
        'channels',
        'channel-monitor',
        'models',
        'pricing',
        'channel-groups',
        'channel-model-maintenance',
      ]) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
    },
    onError: (error) => {
      setConfirmOpen(false)
      setFailure(getServerErrorMessage(error))
    },
  })
  const busy = mutation.isPending || inventory.isFetching
  const toggle = (name: string, checked: boolean) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (checked) next.add(name)
      else next.delete(name)
      return next
    })
  }
  const refresh = () => {
    setSelected(new Set())
    setConfirmOpen(false)
    setFailure('')
    void inventory.refetch()
  }

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) props.onClose()
        }}
      >
        <DialogContent
          className='flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-5xl'
          showCloseButton={!mutation.isPending}
        >
          <DialogHeader>
            <DialogTitle>{t('Model offlining')}</DialogTitle>
            <DialogDescription>
              {t(
                'Browse models by channel type. Selected models are removed from every channel, including disabled channels.'
              )}
            </DialogDescription>
          </DialogHeader>
          <div className='grid gap-3 sm:grid-cols-[220px_1fr_auto]'>
            <div className='space-y-1'>
              <Label htmlFor='offline-channel-type'>{t('Channel Type')}</Label>
              <Select
                value={type}
                onValueChange={(value) => {
                  setType(value || 'all')
                  setPage(0)
                }}
                disabled={busy}
              >
                <SelectTrigger id='offline-channel-type' className='w-full'>
                  <SelectValue>
                    {type === 'all'
                      ? t('All channel types')
                      : typeName(Number(type))}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value='all'>
                      {t('All channel types')}
                    </SelectItem>
                    {channelTypes.map((value) => (
                      <SelectItem key={value} value={String(value)}>
                        {typeName(value)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className='space-y-1'>
              <Label htmlFor='offline-model-search'>
                {t('Search models or channels')}
              </Label>
              <Input
                id='offline-model-search'
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(0)
                }}
                disabled={mutation.isPending}
                placeholder={t('Model, channel, group or tag')}
              />
            </div>
            <Button
              variant='outline'
              className='self-end'
              disabled={busy}
              onClick={refresh}
            >
              {t('Refresh')}
            </Button>
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <Badge variant='secondary'>
              {t('{{count}} models', { count: models.length })}
            </Badge>
            <Badge variant='outline'>
              {t('{{count}} selected', { count: selected.size })}
            </Badge>
            <Button
              variant='ghost'
              size='sm'
              disabled={
                busy ||
                !canWrite ||
                filtered.length === 0 ||
                new Set([...selected, ...filtered.map((model) => model.name)])
                  .size > 1000
              }
              onClick={() =>
                setSelected(
                  new Set([...selected, ...filtered.map((model) => model.name)])
                )
              }
            >
              {t('Select filtered models')}
            </Button>
            <Button
              variant='ghost'
              size='sm'
              disabled={busy || !selected.size}
              onClick={() => setSelected(new Set())}
            >
              {t('Clear selection')}
            </Button>
            <Button
              variant={selectedOnly ? 'secondary' : 'ghost'}
              size='sm'
              aria-pressed={selectedOnly}
              onClick={() => {
                setSelectedOnly(!selectedOnly)
                setPage(0)
              }}
            >
              {t('Selected only')}
            </Button>
          </div>
          {(failure || inventory.isError) && (
            <Alert variant='destructive'>
              <AlertDescription>
                {failure || getServerErrorMessage(inventory.error)}
              </AlertDescription>
            </Alert>
          )}
          {!canWrite && (
            <Alert>
              <AlertDescription>
                {t('No permission to perform this action')}
              </AlertDescription>
            </Alert>
          )}
          <div
            className='min-h-0 flex-1 overflow-y-auto overscroll-contain'
            aria-label={t('Channel model inventory')}
          >
            {inventory.isPending ? (
              <Skeleton className='h-48 w-full' />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className='w-10'>
                      <span className='sr-only'>{t('Select')}</span>
                    </TableHead>
                    <TableHead>{t('Model')}</TableHead>
                    <TableHead>{t('Channel Type')}</TableHead>
                    <TableHead>{t('Matching channels')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((model) => (
                    <TableRow key={model.name}>
                      <TableCell>
                        <Checkbox
                          aria-label={model.name}
                          checked={selected.has(model.name)}
                          disabled={
                            busy ||
                            !canWrite ||
                            (!selected.has(model.name) && selected.size >= 1000)
                          }
                          onCheckedChange={(checked) =>
                            toggle(model.name, checked === true)
                          }
                        />
                      </TableCell>
                      <TableCell className='max-w-72 font-mono text-xs break-all whitespace-normal'>
                        {model.name}
                      </TableCell>
                      <TableCell className='max-w-40 whitespace-normal'>
                        <div className='flex flex-wrap gap-1'>
                          {[
                            ...new Set(
                              model.channels.map((channel) => channel.type)
                            ),
                          ].map((value) => (
                            <Badge key={value} variant='outline'>
                              {typeName(value)}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className='max-w-sm whitespace-normal'>
                        <details>
                          <summary className='cursor-pointer'>
                            {t('{{count}} channels', {
                              count: model.channels.length,
                            })}
                          </summary>
                          <ul className='mt-2 space-y-2 text-xs'>
                            {model.channels.map((channel) => (
                              <li key={channel.id} className='break-words'>
                                <span className='font-medium'>
                                  #{channel.id} {channel.name}
                                </span>
                                <span className='text-muted-foreground'>
                                  {' '}
                                  · {channel.group || t('Unassigned')} ·{' '}
                                  {channel.status === 1
                                    ? t('Enabled')
                                    : t('Disabled')}
                                  {channel.tag ? ` · ${channel.tag}` : ''}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {!inventory.isPending && !inventory.isError && !filtered.length && (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{t('No matching models')}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
          </div>
          <div className='flex items-center justify-between gap-2'>
            <span className='text-muted-foreground text-xs'>
              {t('Page {{page}} of {{total}}', {
                page: currentPage + 1,
                total: lastPage + 1,
              })}
            </span>
            <div className='flex gap-2'>
              <Button
                variant='outline'
                size='sm'
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
              >
                {t('Previous')}
              </Button>
              <Button
                variant='outline'
                size='sm'
                disabled={currentPage === lastPage}
                onClick={() => setPage(currentPage + 1)}
              >
                {t('Next')}
              </Button>
            </div>
          </div>
          <Alert>
            <AlertDescription>
              {t(
                'Exact published model names only. Channels, credentials, pricing and other aliases are kept. You can undo this removal from Model maintenance.'
              )}
            </AlertDescription>
          </Alert>
          <div className='flex items-start gap-2'>
            <Checkbox
              id='block-model-sync'
              checked={blockSync}
              onCheckedChange={(value) => setBlockSync(value === true)}
              disabled={busy || !canWrite}
            />
            <div className='space-y-1'>
              <Label htmlFor='block-model-sync'>
                {t('Prevent sync from adding these models again')}
              </Label>
              <p className='text-muted-foreground text-xs'>
                {blockSync
                  ? t(
                      'Applies to upstream and unified model sync. Manual channel edits remain available.'
                    )
                  : t(
                      'Sync may add these models again when this option is off.'
                    )}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant='outline'
              disabled={mutation.isPending}
              onClick={props.onClose}
            >
              {t('Close')}
            </Button>
            <Button
              variant='destructive'
              disabled={
                busy ||
                !canWrite ||
                !selectedModels.length ||
                inventory.isError ||
                Boolean(failure)
              }
              onClick={() => setConfirmOpen(true)}
            >
              {t('Review removal ({{count}})', {
                count: selectedModels.length,
              })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!mutation.isPending) setConfirmOpen(open)
        }}
        title={t('Remove selected models from all channels?')}
        desc={t(
          'Remove {{models}} model(s) from {{channels}} channel(s). {{empty}} channel(s) will have no models left. This includes channels outside the current type filter.',
          {
            models: selectedModels.length,
            channels: affected.length,
            empty: emptyCount,
          }
        )}
        confirmText={t('Confirm removal')}
        destructive
        isLoading={mutation.isPending}
        disabled={
          !canWrite ||
          !selectedModels.length ||
          busy ||
          impact.isFetching ||
          !impact.data ||
          impact.isError
        }
        className='max-h-[90dvh] overflow-y-auto sm:max-w-3xl'
        handleConfirm={() => {
          if (
            inventory.data &&
            impact.data &&
            !impact.isFetching &&
            !impact.isError &&
            canWrite &&
            !busy
          ) {
            mutation.mutate({
              models: selectedModels.map((model) => model.name),
              revision: inventory.data.revision,
              block_sync: blockSync,
              impact_revision: impact.data.revision,
            })
          }
        }}
      >
        <div className='max-h-[55dvh] space-y-3 overflow-y-auto overscroll-contain'>
          <p className='font-mono text-xs break-all'>
            {selectedModels.map((model) => model.name).join(', ')}
          </p>
          {impact.isFetching && <Skeleton className='h-32 w-full' />}
          {impact.isError && (
            <Alert variant='destructive'>
              <AlertDescription>
                {getServerErrorMessage(impact.error)}
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => void impact.refetch()}
                >
                  {t('Refresh preview')}
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {impact.data && !impact.isFetching && !impact.isError && (
            <ModelOfflineImpact preview={impact.data} />
          )}
        </div>
      </ConfirmDialog>
    </>
  )
}
