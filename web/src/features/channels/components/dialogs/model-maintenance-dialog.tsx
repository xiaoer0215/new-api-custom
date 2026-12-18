import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { formatTimestampToDate } from '@/lib/format'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import {
  getChannelModelBlocks,
  getChannelModelHistory,
  getChannelModelOverview,
  permanentlyBlockChannelModelHistory,
  releaseChannelModelBlock,
  restoreChannelModelOperation,
  type ChannelModelBlock,
  type ChannelModelOperation,
  type ChannelModelReviewTarget,
} from '../../api'
import { maintenanceIssueLabels } from '../../lib/model-maintenance'
import { ChannelModelReviewDialog } from './channel-model-review-dialog'
import { ModelBatchDialog } from './model-batch-dialog'
import { ModelIssueQueueDialog } from './model-issue-queue-dialog'
import {
  MaintenanceIssueList,
  MaintenanceHistoryList,
} from './model-maintenance-lists'
import { ModelPublishPresetDialog } from './model-publish-preset-dialog'

type MaintenanceAction =
  | { kind: 'release'; block: ChannelModelBlock }
  | { kind: 'block'; operation: ChannelModelOperation }
  | { kind: 'restore'; operation: ChannelModelOperation }
const queryRoot = ['channel-model-maintenance']

export function ModelMaintenanceDialog({
  onClose,
  onEditChannel,
}: {
  onClose: () => void
  onEditChannel?: (id: number) => Promise<void>
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const user = useAuthStore((state) => state.auth.user)
  const canWrite = hasPermission(
    user,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.WRITE
  )
  const [tab, setTab] = useState<'overview' | 'blocks' | 'history'>('overview')
  const [section, setSection] = useState<
    'maintenance' | 'publish' | 'review' | 'queue' | 'batch'
  >('maintenance')
  const [visitedSections, setVisitedSections] = useState(
    () => new Set(['maintenance'])
  )
  const [batchModels, setBatchModels] = useState<string[]>([])
  const [batchTargets, setBatchTargets] = useState<number[]>([])
  const [batchTargetGroups, setBatchTargetGroups] = useState<
    Record<number, string[]>
  >({})
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('all')
  const [page, setPage] = useState(1)
  const [action, setAction] = useState<MaintenanceAction | null>(null)
  const [reviewTargets, setReviewTargets] = useState<
    ChannelModelReviewTarget[] | undefined
  >()
  const [failure, setFailure] = useState('')
  const overview = useQuery({
    queryKey: [...queryRoot, 'overview'],
    queryFn: getChannelModelOverview,
    enabled: tab === 'overview',
    retry: false,
    refetchOnWindowFocus: false,
  })
  const blocks = useQuery({
    queryKey: [...queryRoot, 'blocks'],
    queryFn: getChannelModelBlocks,
    enabled: tab === 'blocks',
    retry: false,
    refetchOnWindowFocus: false,
  })
  const history = useQuery({
    queryKey: [...queryRoot, 'history', page],
    queryFn: () => getChannelModelHistory(page),
    enabled: tab === 'history',
    retry: false,
    refetchOnWindowFocus: false,
  })

  const refresh = async () => {
    await Promise.all(
      [
        'channel-model-maintenance',
        'channel-model-inventory',
        'channels',
        'channel-monitor',
        'models',
        'pricing',
        'channel-groups',
      ].map((key) => client.invalidateQueries({ queryKey: [key] }))
    )
  }
  const mutation = useMutation({
    mutationFn: async (selected: MaintenanceAction) => {
      if (selected.kind === 'release') {
        await releaseChannelModelBlock(selected.block)
        return { kind: 'released' as const }
      }
      if (selected.kind === 'block') {
        await permanentlyBlockChannelModelHistory(selected.operation.id)
        return { kind: 'blocked' as const }
      }
      return {
        kind: 'restored' as const,
        result: await restoreChannelModelOperation(selected.operation.id),
      }
    },
    retry: false,
    onSuccess: (result) => {
      let message = t('Sync block released. No models were added.')
      if (result.kind === 'restored') {
        message = t(
          'Restored {{count}} channel-model entries; skipped {{skipped}} deleted or replaced channels.',
          {
            count: result.result.restored_models,
            skipped: result.result.skipped_channel_ids.length,
          }
        )
      } else if (result.kind === 'blocked') {
        message = t('Models are now permanently blocked from channel sync.')
      }
      toast.success(message)
      setAction(null)
      setFailure('')
      void refresh()
    },
    onError: (error) => {
      setFailure(getServerErrorMessage(error))
      void refresh()
    },
  })
  const query = { overview, blocks, history }[tab]
  const needle = search.trim().toLowerCase()
  const issues = (overview.data?.issues || []).filter(
    (item) =>
      (kind === 'all' || item.kind === kind) &&
      [
        item.model,
        item.group,
        ...item.channels.map((channel) => `${channel.id} ${channel.name}`),
      ].some((value) => value.toLowerCase().includes(needle))
  )
  const filteredBlocks = (blocks.data || []).filter(
    (item) =>
      item.model.toLowerCase().includes(needle) ||
      String(item.actor_id).includes(needle)
  )
  const total = {
    overview: issues.length,
    blocks: filteredBlocks.length,
    history: history.data?.total || 0,
  }[tab]
  const pageSize = tab === 'history' ? 20 : 50
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const currentPage = tab === 'history' ? page : Math.min(page, pages)
  const start = (currentPage - 1) * pageSize
  const selectSection = (value: string) => {
    if (
      value !== 'maintenance' &&
      value !== 'publish' &&
      value !== 'review' &&
      value !== 'queue' &&
      value !== 'batch'
    ) {
      return
    }
    if (value !== 'review') setReviewTargets(undefined)
    setSection(value)
    setVisitedSections((current) => new Set([...current, value]))
  }
  const openBatch = (
    models: string[] = [],
    targets: number[] = [],
    groups: Record<number, string[]> = {}
  ) => {
    setBatchModels(models)
    setBatchTargets(targets)
    setBatchTargetGroups(groups)
    selectSection('batch')
  }
  const openHistoricalReview = (operation: ChannelModelOperation) => {
    const targets = operation.channels.flatMap((channel) =>
      channel.removed.map((model) => ({
        channel_id: channel.channel_id,
        channel_name: channel.name,
        model,
      }))
    )
    setReviewTargets(targets)
    setSection('review')
    setVisitedSections((current) => new Set([...current, 'review']))
  }

  let actionTitle = t('Undo this removal?')
  let actionDescription = t(
    'Only models removed by this operation will be added back. Current groups and settings are kept. Deleted or replaced channels are skipped. Its sync blocks will be released.'
  )
  let actionConfirmText = t('Confirm restore')
  if (action?.kind === 'release') {
    actionTitle = t('Release sync block?')
    actionDescription = t(
      'This allows future sync to add the model again. Existing channel model lists will not change.'
    )
    actionConfirmText = t('Release block')
  } else if (action?.kind === 'block') {
    actionTitle = t('Permanently block model sync?')
    actionDescription = t(
      'These models will stay removed from every channel and future upstream sync will not add them back.'
    )
    actionConfirmText = t('Permanently block sync')
  }

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) onClose()
        }}
      >
        <DialogContent
          className='flex max-h-[90dvh] w-[calc(100vw-2rem)] flex-col overflow-hidden sm:max-w-5xl'
          showCloseButton={!mutation.isPending}
        >
          <DialogHeader>
            <DialogTitle>{t('Model maintenance')}</DialogTitle>
            <DialogDescription>
              {t(
                'Manage publishing, batch testing and channel maintenance in one place.'
              )}
            </DialogDescription>
          </DialogHeader>
          <Tabs
            value={section}
            onValueChange={selectSection}
            className='min-h-0 flex-1 overflow-hidden'
          >
            <TabsList
              variant='line'
              className='w-full shrink-0 justify-start overflow-x-auto'
            >
              <TabsTrigger value='maintenance'>
                {t('Model maintenance')}
              </TabsTrigger>
              <TabsTrigger value='publish'>
                {t('Model publishing preset')}
              </TabsTrigger>
              <TabsTrigger value='review'>{t('Batch model test')}</TabsTrigger>
              <TabsTrigger value='queue'>{t('Model issue queue')}</TabsTrigger>
              <TabsTrigger value='batch'>
                {t('Bulk add-back and migration')}
              </TabsTrigger>
            </TabsList>
            <TabsContent
              value='maintenance'
              keepMounted
              className='min-h-0 flex-1 overflow-hidden'
            >
              <Tabs
                value={tab}
                onValueChange={(value) => {
                  if (
                    value !== 'overview' &&
                    value !== 'blocks' &&
                    value !== 'history'
                  ) {
                    return
                  }
                  setTab(value)
                  setSearch('')
                  setPage(1)
                  setFailure('')
                }}
                className='min-h-0 flex-1 overflow-hidden'
              >
                <TabsList className='w-full shrink-0'>
                  <TabsTrigger value='overview'>
                    {t('Maintenance overview')}
                  </TabsTrigger>
                  <TabsTrigger value='blocks'>
                    {t('Offlining list')}
                  </TabsTrigger>
                  <TabsTrigger value='history'>
                    {t('Removal history')}
                  </TabsTrigger>
                </TabsList>
                <div className='flex flex-wrap items-center gap-2 pt-2'>
                  {tab !== 'history' && (
                    <Input
                      aria-label={t('Search maintenance records')}
                      placeholder={t('Search maintenance records')}
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value)
                        setPage(1)
                      }}
                      className='min-w-0 flex-1'
                    />
                  )}
                  {tab === 'overview' && (
                    <Select
                      value={kind}
                      onValueChange={(value) => {
                        setKind(String(value))
                        setPage(1)
                      }}
                    >
                      <SelectTrigger
                        aria-label={t('Issue type')}
                        className='w-48'
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value='all'>
                          {t('All issue types')}
                        </SelectItem>
                        {Object.entries(maintenanceIssueLabels).map(
                          ([value, label]) => (
                            <SelectItem key={value} value={value}>
                              {t(label)}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                  )}
                  <Button
                    variant='outline'
                    size='sm'
                    disabled={query.isFetching || mutation.isPending}
                    onClick={() => void query.refetch()}
                  >
                    {t('Refresh')}
                  </Button>
                </div>
                {!canWrite && (
                  <p className='text-muted-foreground text-xs'>
                    {t(
                      'Read-only access. Changes require channel write permission.'
                    )}
                  </p>
                )}
                {query.isError && (
                  <Alert variant='destructive'>
                    <AlertDescription>
                      {getServerErrorMessage(query.error)}
                    </AlertDescription>
                  </Alert>
                )}
                {query.isPending && (
                  <Skeleton className='h-48 w-full shrink-0' />
                )}
                {!query.isPending && !query.isError && (
                  <>
                    <TabsContent
                      value='overview'
                      className='min-h-0 space-y-3 overflow-y-auto overscroll-contain'
                      aria-label={t('Maintenance results')}
                    >
                      <div className='grid grid-cols-2 gap-2 sm:grid-cols-4'>
                        {[
                          [t('Channels'), overview.data?.channels],
                          [t('Models'), overview.data?.models],
                          [t('Offlining list'), overview.data?.blocked],
                          [t('Items to review'), overview.data?.issues.length],
                        ].map(([label, value]) => (
                          <div
                            key={String(label)}
                            className='rounded-lg border p-3'
                          >
                            <p className='text-muted-foreground text-xs'>
                              {label}
                            </p>
                            <p className='mt-1 text-xl font-semibold'>
                              {value ?? '—'}
                            </p>
                          </div>
                        ))}
                      </div>
                      <p className='text-muted-foreground text-xs'>
                        {t(
                          'Configuration checks only, not live upstream tests. Disabled channels may be intentional. Plugin pricing requires manual review.'
                        )}
                      </p>
                      <MaintenanceIssueList
                        items={issues.slice(start, start + pageSize)}
                      />
                      {overview.data && (
                        <p className='text-muted-foreground text-xs'>
                          {t('Last checked')}:{' '}
                          {formatTimestampToDate(overview.data.checked_at)}
                        </p>
                      )}
                    </TabsContent>
                    <TabsContent
                      value='blocks'
                      className='min-h-0 space-y-3 overflow-y-auto overscroll-contain'
                    >
                      <p className='text-muted-foreground text-xs'>
                        {t(
                          'Listed models cannot be re-added by upstream or unified sync. Releasing a block does not restore models immediately.'
                        )}
                      </p>
                      {filteredBlocks
                        .slice(start, start + pageSize)
                        .map((item) => (
                          <div
                            key={item.id}
                            className='flex items-start justify-between gap-3 rounded-lg border p-3'
                          >
                            <div className='min-w-0 space-y-1'>
                              <p className='font-mono text-sm break-all'>
                                {item.model}
                              </p>
                              <p className='text-muted-foreground text-xs'>
                                {t('Operator ID')}: {item.actor_id} ·{' '}
                                {formatTimestampToDate(item.created_at)} · #
                                {item.operation_id}
                              </p>
                            </div>
                            <Button
                              tone='info'
                              variant='outline'
                              size='sm'
                              disabled={!canWrite || mutation.isPending}
                              onClick={() => {
                                setFailure('')
                                setAction({ kind: 'release', block: item })
                              }}
                            >
                              {t('Release block')}
                            </Button>
                            <Button
                              size='sm'
                              variant='outline'
                              disabled={!canWrite || mutation.isPending}
                              onClick={() => openBatch([item.model])}
                            >
                              {t('Add back')}
                            </Button>
                          </div>
                        ))}
                      {!filteredBlocks.length && !query.isError && (
                        <p className='text-muted-foreground py-8 text-center'>
                          {t('No matching records')}
                        </p>
                      )}
                    </TabsContent>
                    <TabsContent
                      value='history'
                      className='min-h-0 space-y-3 overflow-y-auto overscroll-contain'
                    >
                      <p className='text-muted-foreground text-xs'>
                        {t(
                          'Only removals recorded after this feature was installed can be undone. Later channel edits are preserved.'
                        )}
                      </p>
                      <MaintenanceHistoryList
                        items={history.data?.items || []}
                        canRestore={canWrite && !mutation.isPending}
                        onTest={openHistoricalReview}
                        onBlock={(operation) => {
                          setFailure('')
                          setAction({ kind: 'block', operation })
                        }}
                        onRestore={(operation) => {
                          setFailure('')
                          setAction({ kind: 'restore', operation })
                        }}
                      />
                    </TabsContent>
                  </>
                )}
              </Tabs>
              <div className='flex shrink-0 items-center justify-between gap-2'>
                <Badge variant='outline'>
                  {t('Page {{page}} of {{total}}', {
                    page: currentPage,
                    total: pages,
                  })}
                </Badge>
                <div className='flex gap-2'>
                  <Button
                    size='sm'
                    variant='outline'
                    disabled={currentPage <= 1 || query.isFetching}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    {t('Previous')}
                  </Button>
                  <Button
                    size='sm'
                    variant='outline'
                    disabled={currentPage >= pages || query.isFetching}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    {t('Next')}
                  </Button>
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant='outline'
                  disabled={mutation.isPending}
                  onClick={onClose}
                >
                  {t('Close')}
                </Button>
              </DialogFooter>
            </TabsContent>
            <TabsContent
              value='publish'
              keepMounted
              className='flex min-h-0 flex-1 flex-col overflow-hidden'
            >
              {visitedSections.has('publish') && (
                <ModelPublishPresetDialog
                  embedded
                  onClose={onClose}
                  onOpenReview={() => selectSection('review')}
                  onOpenBatch={openBatch}
                />
              )}
            </TabsContent>
            <TabsContent
              value='review'
              keepMounted
              className='flex min-h-0 flex-1 flex-col overflow-hidden'
            >
              {visitedSections.has('review') && (
                <ChannelModelReviewDialog
                  embedded
                  open
                  onOpenChange={() => undefined}
                  initialTargets={reviewTargets}
                />
              )}
            </TabsContent>
            <TabsContent
              value='queue'
              keepMounted
              className='flex min-h-0 flex-1 flex-col overflow-hidden'
            >
              {visitedSections.has('queue') && (
                <ModelIssueQueueDialog
                  embedded
                  onClose={onClose}
                  onOpenBatch={(models) => openBatch(models)}
                  onEditChannel={onEditChannel || (async () => undefined)}
                />
              )}
            </TabsContent>
            <TabsContent
              value='batch'
              keepMounted
              className='flex min-h-0 flex-1 flex-col overflow-hidden'
            >
              {visitedSections.has('batch') && (
                <ModelBatchDialog
                  key={batchModels.join('\n')}
                  embedded
                  onClose={onClose}
                  initialModels={batchModels}
                  initialTargets={batchTargets}
                  targetGroups={batchTargetGroups}
                />
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setAction(null)
        }}
        title={actionTitle}
        desc={actionDescription}
        confirmText={actionConfirmText}
        isLoading={mutation.isPending}
        disabled={!canWrite}
        handleConfirm={() => {
          if (action && canWrite) mutation.mutate(action)
        }}
        className='sm:max-w-xl'
      >
        <p className='max-h-40 overflow-y-auto font-mono text-xs break-all'>
          {action?.kind === 'release'
            ? action.block.model
            : action?.operation.models.join(', ')}
        </p>
        {failure && (
          <Alert variant='destructive'>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        )}
      </ConfirmDialog>
    </>
  )
}
