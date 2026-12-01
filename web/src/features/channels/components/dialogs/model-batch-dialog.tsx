import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
import { Textarea } from '@/components/ui/textarea'
import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { getChannelModelBlocks, getChannelModelInventory } from '../../api'
import { batchMappingConflictLabels } from '../../lib/model-maintenance'
import {
  applyModelBatch,
  previewModelBatch,
  type ModelBatchPreview,
  type ModelBatchRequest,
} from '../../model-maintenance-api'
import { ModelBatchChannelPicker } from './model-batch-picker'
import { ModelChangePreview } from './model-change-preview'

export function ModelBatchDialog(props: {
  onClose: () => void
  initialModels: string[]
  initialTargets?: number[]
  targetGroups?: Record<number, string[]>
  embedded?: boolean
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const user = useAuthStore((state) => state.auth.user)
  const canWrite = hasPermission(
    user,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.WRITE
  )
  const [mode, setMode] = useState<'add' | 'move'>('add')
  const [modelText, setModelText] = useState(props.initialModels.join('\n'))
  const [modelSearch, setModelSearch] = useState('')
  const [sources, setSources] = useState<number[]>([])
  const [targets, setTargets] = useState<number[]>(props.initialTargets || [])
  const [releaseBlocks, setReleaseBlocks] = useState(false)
  const [allowLoss, setAllowLoss] = useState(false)
  const [review, setReview] = useState<{
    request: ModelBatchRequest
    preview: ModelBatchPreview
  } | null>(null)
  const [failure, setFailure] = useState('')
  const inventory = useQuery({
    queryKey: ['channel-model-inventory'],
    queryFn: getChannelModelInventory,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const blocks = useQuery({
    queryKey: ['channel-model-maintenance', 'blocks'],
    queryFn: getChannelModelBlocks,
    staleTime: 0,
    retry: false,
  })
  const names = useMemo(
    () => [
      ...new Set(
        modelText
          .split(/[\n,]/)
          .map((name) => name.trim())
          .filter(Boolean)
      ),
    ],
    [modelText]
  )
  const catalog = useMemo(
    () =>
      [
        ...new Set([
          ...(inventory.data?.channels.flatMap((channel) =>
            channel.models
              .split(',')
              .map((name) => name.trim())
              .filter(Boolean)
          ) || []),
          ...(blocks.data?.map((block) => block.model) || []),
        ]),
      ].sort(),
    [inventory.data, blocks.data]
  )
  const matching = catalog.filter((name) =>
    name.toLowerCase().includes(modelSearch.toLowerCase().trim())
  )
  const previewMutation = useMutation({
    mutationFn: async (request: ModelBatchRequest) => ({
      request,
      preview: await previewModelBatch(request),
    }),
    retry: false,
    onSuccess: (result) => {
      setReview(result)
      setAllowLoss(false)
      setFailure('')
    },
    onError: (error) => setFailure(getServerErrorMessage(error)),
  })
  const applyMutation = useMutation({
    mutationFn: applyModelBatch,
    retry: false,
    onSuccess: (result) => {
      toast.success(
        t(
          'Added {{added}} entries, removed {{removed}} entries and added {{routes}} routing entries.',
          {
            added: result.added_entries,
            removed: result.removed_entries,
            routes: result.routing_added,
          }
        )
      )
      setReview(null)
      setFailure('')
      setModelText('')
      for (const key of [
        'channel-model-maintenance',
        'channel-model-inventory',
        'channels',
        'models',
        'pricing',
        'channel-monitor',
        'channel-groups',
      ]) {
        void client.invalidateQueries({ queryKey: [key] })
      }
    },
    onError: (error) => setFailure(getServerErrorMessage(error)),
  })
  const busy = previewMutation.isPending || applyMutation.isPending
  const valid =
    names.length > 0 &&
    names.length <= 1000 &&
    names.every((name) => new TextEncoder().encode(name).length <= 255) &&
    targets.length > 0 &&
    targets.length <= 1000 &&
    sources.length <= 1000 &&
    names.length * targets.length <= 20000 &&
    (mode === 'add' || sources.length > 0)
  const losesRoute =
    review?.preview.routes.some(
      (route) => route.before > 0 && route.after === 0
    ) || false
  const Panel = props.embedded ? 'div' : DialogContent
  return (
    <>
      <Dialog
        open={!props.embedded}
        onOpenChange={(open) => {
          if (!open && !busy) props.onClose()
        }}
      >
        <Panel
          className={
            props.embedded
              ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
              : 'flex max-h-[90dvh] w-[calc(100vw-2rem)] flex-col overflow-hidden sm:max-w-5xl'
          }
          {...(!props.embedded ? { showCloseButton: !busy } : {})}
        >
          <DialogHeader>
            <DialogTitle>{t('Bulk add-back and migration')}</DialogTitle>
            <DialogDescription>
              {t(
                'Choose exact model names and target channels. Migration adds to targets before removing from selected sources in one transaction.'
              )}
            </DialogDescription>
          </DialogHeader>
          <div className='min-h-0 space-y-4 overflow-y-auto overscroll-contain'>
            <div className='space-y-2'>
              <Label>{t('Operation')}</Label>
              <Select
                value={mode}
                onValueChange={(value) => {
                  if (value === 'add' || value === 'move') {
                    setMode(value)
                    setSources([])
                    setTargets([])
                    setFailure('')
                  }
                }}
                disabled={busy}
              >
                <SelectTrigger aria-label={t('Operation')}>
                  <SelectValue>
                    {mode === 'add'
                      ? t('Add back to selected channels')
                      : t('Move from source to target channels')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value='add'>
                      {t('Add back to selected channels')}
                    </SelectItem>
                    <SelectItem value='move'>
                      {t('Move from source to target channels')}
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className='space-y-2'>
              <Label htmlFor='batch-model-names'>
                {t('Model names, one per line or comma-separated')}
              </Label>
              <Textarea
                id='batch-model-names'
                value={modelText}
                onChange={(event) => setModelText(event.target.value)}
                disabled={busy}
                maxLength={300000}
                rows={4}
                className='font-mono text-xs'
              />
              <p className='text-muted-foreground text-xs'>
                {t('{{count}} selected', { count: names.length })} ·{' '}
                {t(
                  'Up to 1,000 models and 20,000 model-channel entries per operation.'
                )}
              </p>
              <details>
                <summary className='cursor-pointer text-sm'>
                  {t('Choose from configured or offlined models')}
                </summary>
                <Input
                  className='my-2'
                  aria-label={t('Search models')}
                  value={modelSearch}
                  onChange={(event) => setModelSearch(event.target.value)}
                  placeholder={t('Search models')}
                />
                <div className='max-h-40 space-y-2 overflow-y-auto'>
                  {matching.slice(0, 100).map((name) => (
                    <label
                      key={name}
                      className='flex items-start gap-2 font-mono text-xs break-all'
                    >
                      <Checkbox
                        checked={names.includes(name)}
                        disabled={
                          busy ||
                          (!names.includes(name) && names.length >= 1000)
                        }
                        onCheckedChange={(checked) =>
                          setModelText(
                            (checked
                              ? [...names, name]
                              : names.filter((value) => value !== name)
                            ).join('\n')
                          )
                        }
                      />
                      {name}
                    </label>
                  ))}
                </div>
                {matching.length > 100 && (
                  <p className='text-muted-foreground text-xs'>
                    {t(
                      'Showing the first 100 matches. Refine the search or paste model names.'
                    )}
                  </p>
                )}
              </details>
            </div>
            <div
              className={
                mode === 'move' ? 'grid gap-3 md:grid-cols-2' : 'grid gap-3'
              }
            >
              {mode === 'move' && (
                <ModelBatchChannelPicker
                  label={t('Source channels')}
                  channels={inventory.data?.channels || []}
                  selected={sources}
                  excluded={targets}
                  onChange={setSources}
                  disabled={busy}
                />
              )}
              <ModelBatchChannelPicker
                label={t('Target channels')}
                channels={inventory.data?.channels || []}
                selected={targets}
                excluded={sources}
                onChange={setTargets}
                disabled={busy}
              />
            </div>
            {mode === 'move' && (
              <Button
                variant='outline'
                size='sm'
                disabled={busy || !sources.length}
                onClick={() =>
                  setModelText(
                    [
                      ...new Set(
                        (inventory.data?.channels || [])
                          .filter((channel) => sources.includes(channel.id))
                          .flatMap((channel) =>
                            channel.models
                              .split(',')
                              .map((name) => name.trim())
                              .filter(Boolean)
                          )
                      ),
                    ].join('\n')
                  )
                }
              >
                {t('Use all models from selected sources')}
              </Button>
            )}
            <label className='flex items-start gap-2 text-sm'>
              <Checkbox
                checked={releaseBlocks}
                onCheckedChange={(value) => setReleaseBlocks(value === true)}
                disabled={busy}
              />
              {t('Also release sync blocks for these models')}
            </label>
            <Alert>
              <AlertDescription>
                {t(
                  'This changes configuration only and does not test upstream model support. Credentials, groups, pricing and channel status stay unchanged. Existing disabled routing entries stay disabled.'
                )}
              </AlertDescription>
            </Alert>
            {mode === 'move' && (
              <p className='text-muted-foreground text-xs'>
                {t(
                  'Missing mapping chains are copied to targets. Conflicting mappings must be resolved first; existing mappings are never overwritten.'
                )}
              </p>
            )}
            {!canWrite && (
              <p className='text-muted-foreground text-xs'>
                {t(
                  'Read-only access. Changes require channel write permission.'
                )}
              </p>
            )}
            {(failure || inventory.isError || blocks.isError) && (
              <Alert variant='destructive'>
                <AlertDescription>
                  {failure ||
                    getServerErrorMessage(inventory.error || blocks.error)}
                </AlertDescription>
              </Alert>
            )}
            {(inventory.isError || blocks.isError) && (
              <Button
                variant='outline'
                onClick={() => {
                  void inventory.refetch()
                  void blocks.refetch()
                }}
              >
                {t('Refresh')}
              </Button>
            )}
          </div>
          <DialogFooter>
            {!props.embedded && (
              <Button variant='outline' disabled={busy} onClick={props.onClose}>
                {t('Close')}
              </Button>
            )}
            <Button
              disabled={
                busy ||
                !valid ||
                inventory.isPending ||
                inventory.isError ||
                blocks.isPending ||
                blocks.isError
              }
              onClick={() => {
                setFailure('')
                previewMutation.mutate({
                  mode,
                  models: names,
                  source_channel_ids: mode === 'move' ? sources : [],
                  target_channel_ids: targets,
                  target_groups: props.targetGroups,
                  release_blocks: releaseBlocks,
                })
              }}
            >
              {t('Preview changes')}
            </Button>
          </DialogFooter>
        </Panel>
      </Dialog>
      <ConfirmDialog
        open={Boolean(review)}
        onOpenChange={(open) => {
          if (!open && !applyMutation.isPending) setReview(null)
        }}
        title={t('Confirm batch model changes')}
        desc={t(
          'Review channel changes, mappings and group routing before applying. No upstream requests will be tested.'
        )}
        confirmText={t('Apply changes')}
        isLoading={applyMutation.isPending}
        disabled={
          !canWrite ||
          !review ||
          review.preview.conflicts.length > 0 ||
          (losesRoute && !allowLoss)
        }
        className='max-h-[90dvh] overflow-y-auto sm:max-w-4xl'
        handleConfirm={() => {
          if (review && canWrite) {
            applyMutation.mutate({
              ...review.request,
              revision: review.preview.revision,
              allow_route_loss: allowLoss,
            })
          }
        }}
      >
        {review && (
          <div className='max-h-[55dvh] space-y-3 overflow-y-auto overscroll-contain'>
            <p className='text-sm'>
              {t('Add {{added}}, remove {{removed}}, add routing {{routes}}.', {
                added: review.preview.added_entries,
                removed: review.preview.removed_entries,
                routes: review.preview.routing_added,
              })}
            </p>
            <ModelChangePreview
              changes={review.preview.changes}
              routes={review.preview.routes}
            />
            {review.preview.blocked_models.length > 0 && (
              <p className='text-sm break-all'>
                {review.preview.release_blocks
                  ? t('Sync blocks to release')
                  : t('Sync blocks will remain')}
                : {review.preview.blocked_models.join(', ')}
              </p>
            )}
            {review.preview.conflicts.length > 0 && (
              <Alert variant='destructive'>
                <AlertDescription>
                  <p>
                    {t('Resolve the model mapping conflicts before applying.')}
                  </p>
                  <ul>
                    {review.preview.conflicts.map((item) => (
                      <li
                        key={`${item.channel_id}:${item.kind}:${item.model}`}
                        className='font-mono text-xs break-all'
                      >
                        #{item.channel_id} {item.model} ·{' '}
                        {t(
                          batchMappingConflictLabels[item.kind] ||
                            'Mapping conflict'
                        )}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {losesRoute && (
              <label className='flex items-start gap-2 text-sm'>
                <Checkbox
                  checked={allowLoss}
                  onCheckedChange={(value) => setAllowLoss(value === true)}
                  disabled={applyMutation.isPending}
                />
                {t(
                  'I accept that the listed model-group routes will have no enabled channel.'
                )}
              </label>
            )}
            {failure && (
              <Alert variant='destructive'>
                <AlertDescription>{failure}</AlertDescription>
              </Alert>
            )}
          </div>
        )}
      </ConfirmDialog>
    </>
  )
}
