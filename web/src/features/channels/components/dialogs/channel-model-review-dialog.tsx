import { useQueryClient } from '@tanstack/react-query'
import { Check, Loader2, Play, Square, Trash2, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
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
import { ScrollArea } from '@/components/ui/scroll-area'

import {
  applyChannelModelReview,
  getChannelModelReviewTargets,
  reviewChannelModelTest,
  type ChannelModelReviewResult,
  type ChannelModelReviewTarget,
} from '../../api'
import { channelsQueryKeys } from '../../lib'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  embedded?: boolean
  initialTargets?: ChannelModelReviewTarget[]
}

const CONCURRENCY = 4

function getReviewStatusLabel(item: ChannelModelReviewResult) {
  if (item.status === 'pending') return 'Not tested'
  if (item.status === 'success') return 'Available'
  if (item.status === 'skipped') return 'Skipped'
  if (item.status !== 'error') return 'Testing model availability...'
  const reason = `${item.error_code || ''} ${item.message || ''}`.toLowerCase()
  if (
    reason.includes('balance') ||
    reason.includes('quota') ||
    reason.includes('insufficient')
  ) {
    return 'Insufficient balance'
  }
  if (
    reason.includes('timeout') ||
    reason.includes('connection') ||
    reason.includes('network')
  ) {
    return 'Website access failed'
  }
  return 'Unavailable'
}

function getReviewStatusClass(status: ChannelModelReviewResult['status']) {
  if (status === 'success') return 'text-green-600'
  if (status === 'error') return 'text-destructive'
  return 'text-muted-foreground'
}

function getReviewDialogText(action: 'offline' | 'delete' | 'restore' | null) {
  if (action === 'delete') {
    return {
      title: 'Permanently delete selected channel models?',
      desc: 'Models will be removed from these channels. Re-adding requires fetching them upstream and passing a test.',
      confirm: 'Delete',
    }
  }
  return {
    title: 'Offline selected channel models?',
    desc: 'Models remain configured but will no longer receive user requests. You can restore them later.',
    confirm: 'Offline',
  }
}

export function ChannelModelReviewDialog(props: Props) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const stopRef = useRef(false)
  const [items, setItems] = useState<ChannelModelReviewResult[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [running, setRunning] = useState(false)
  const [confirmAction, setConfirmAction] = useState<
    'offline' | 'delete' | 'restore' | null
  >(null)
  const [skippedChannels, setSkippedChannels] = useState(0)
  const [error, setError] = useState('')
  const Panel = props.embedded ? 'div' : DialogContent

  const keyOf = (
    item: Pick<ChannelModelReviewResult, 'channel_id' | 'model'>
  ) => `${item.channel_id}:${item.model}`
  const loadTargets = useCallback(async () => {
    setLoading(true)
    setError('')
    setSelected(new Set())
    try {
      if (props.initialTargets) {
        setSkippedChannels(0)
        setItems(
          props.initialTargets.map((item) => ({ ...item, status: 'pending' }))
        )
        return
      }
      const response = await getChannelModelReviewTargets()
      setSkippedChannels(response.skipped_channels)
      setItems(response.targets.map((item) => ({ ...item, status: 'pending' })))
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t('Failed to load model review targets')
      )
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [props.initialTargets, t])

  useEffect(() => {
    if (props.open) void loadTargets()
    else {
      stopRef.current = true
      setRunning(false)
    }
  }, [props.open, loadTargets])
  useEffect(
    () => () => {
      stopRef.current = true
    },
    []
  )

  const runTests = async () => {
    if (!items.length || running) return
    stopRef.current = false
    setRunning(true)
    setSelected(new Set())
    setItems((current) =>
      current.map((item) => ({
        ...item,
        status: 'pending',
        message: '',
        error_code: '',
        response_time: undefined,
      }))
    )
    let cursor = 0
    const worker = async () => {
      while (!stopRef.current) {
        const index = cursor++
        if (index >= items.length) return
        const target = items[index]
        setItems((current) =>
          current.map((item) =>
            keyOf(item) === keyOf(target)
              ? { ...item, status: 'testing' }
              : item
          )
        )
        try {
          const response = await reviewChannelModelTest(
            target.channel_id,
            target.model
          )
          const skipped = response.error_code === 'CHANNEL_REVIEW_SKIPPED'
          setItems((current) =>
            current.map((item) =>
              keyOf(item) === keyOf(target)
                ? {
                    ...item,
                    status: skipped
                      ? 'skipped'
                      : response.success
                        ? 'success'
                        : 'error',
                    message: response.message,
                    error_code: response.error_code,
                    response_time: response.time,
                  }
                : item
            )
          )
        } catch (cause) {
          setItems((current) =>
            current.map((item) =>
              keyOf(item) === keyOf(target)
                ? {
                    ...item,
                    status: 'skipped',
                    message:
                      cause instanceof Error ? cause.message : t('Test failed'),
                  }
                : item
            )
          )
        }
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, items.length) }, () =>
        worker()
      )
    )
    setRunning(false)
    if (stopRef.current) toast.info(t('Batch test stopped'))
    else toast.success(t('Batch model test completed'))
  }

  const selectable = items.filter(
    (item) => getReviewStatusLabel(item) === 'Unavailable'
  )
  const selectedItems = selectable.filter((item) => selected.has(keyOf(item)))
  const applyAction = async () => {
    if (!confirmAction) return
    const pairs = selectedItems.map(({ channel_id, model }) => ({
      channel_id,
      model,
    }))
    if (!pairs.length) return
    setError('')
    setLoading(true)
    try {
      await applyChannelModelReview(confirmAction, pairs)
      toast.success(
        t('Updated {{count}} channel models', { count: pairs.length })
      )
      setSelected(new Set())
      setConfirmAction(null)
      const applied = new Set(pairs.map(keyOf))
      setItems((current) => current.filter((item) => !applied.has(keyOf(item))))
      await queryClient.invalidateQueries({
        queryKey: channelsQueryKeys.lists(),
      })
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t('Failed to update model review')
      )
    } finally {
      setLoading(false)
    }
  }

  const confirmText = getReviewDialogText(confirmAction)
  const toggle = (key: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })

  return (
    <>
      <Dialog
        open={props.embedded ? false : props.open}
        onOpenChange={props.onOpenChange}
      >
        <Panel
          className={
            props.embedded
              ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
              : 'sm:max-w-5xl'
          }
        >
          <DialogHeader>
            <DialogTitle>{t('Batch test enabled channel models')}</DialogTitle>
            <DialogDescription>
              {t(
                'Tests use the existing channel test request. Disabled and channel-monitor blocked channels are excluded. Results require manual review.'
              )}
            </DialogDescription>
          </DialogHeader>
          <div className='flex flex-wrap items-center gap-2'>
            <Button
              variant='violet'
              onClick={() => void runTests()}
              disabled={loading || running || items.length === 0}
            >
              <Play className='size-4' />
              {t('Start batch test')}
            </Button>
            {running && (
              <Button
                variant='outline'
                onClick={() => {
                  stopRef.current = true
                }}
              >
                <Square className='size-4' />
                {t('Stop')}
              </Button>
            )}
            <Button
              variant='outline'
              onClick={() => void loadTargets()}
              disabled={loading || running}
            >
              <Undo2 className='size-4' />
              {t('Refresh targets')}
            </Button>
            <span className='text-muted-foreground text-sm'>
              {t('{{count}} models · {{skipped}} channels excluded', {
                count: items.length,
                skipped: skippedChannels,
              })}
            </span>
          </div>
          {error && (
            <p role='alert' className='text-destructive text-sm'>
              {error}
            </p>
          )}
          {loading ? (
            <div className='text-muted-foreground flex h-48 items-center justify-center gap-2'>
              <Loader2 className='size-4 animate-spin' />
              {t('Loading...')}
            </div>
          ) : (
            <ScrollArea className='h-[min(55dvh,520px)] rounded-md border'>
              <div className='min-w-[720px]'>
                <div className='bg-muted/50 sticky top-0 z-10 grid grid-cols-[36px_1fr_1.2fr_100px_1fr] gap-3 border-b px-3 py-2 text-xs font-medium'>
                  <Checkbox
                    className='data-disabled:cursor-not-allowed data-disabled:opacity-40'
                    aria-label={t('Select all unavailable models')}
                    disabled={selectable.length === 0}
                    indeterminate={
                      selectedItems.length > 0 &&
                      selectedItems.length < selectable.length
                    }
                    checked={
                      selectable.length > 0 &&
                      selectedItems.length === selectable.length
                    }
                    onCheckedChange={(checked) =>
                      setSelected(
                        checked ? new Set(selectable.map(keyOf)) : new Set()
                      )
                    }
                  />{' '}
                  <span>{t('Channel')}</span>
                  <span>{t('Model')}</span>
                  <span>{t('Status')}</span>
                  <span>{t('Result')}</span>
                </div>
                {items.map((item) => (
                  <div
                    key={keyOf(item)}
                    className='grid grid-cols-[36px_1fr_1.2fr_100px_1fr] items-center gap-3 border-b px-3 py-2 text-sm last:border-0'
                  >
                    <Checkbox
                      className='data-disabled:cursor-not-allowed data-disabled:opacity-40'
                      aria-label={t('Select {{model}}', { model: item.model })}
                      checked={
                        getReviewStatusLabel(item) === 'Unavailable' &&
                        selected.has(keyOf(item))
                      }
                      disabled={getReviewStatusLabel(item) !== 'Unavailable'}
                      onCheckedChange={(checked) =>
                        toggle(keyOf(item), Boolean(checked))
                      }
                    />
                    <span className='truncate' title={item.channel_name}>
                      {item.channel_name}{' '}
                      <span className='text-muted-foreground'>
                        #{item.channel_id}
                      </span>
                    </span>
                    <span className='truncate' title={item.model}>
                      {item.model}
                    </span>
                    <span className={getReviewStatusClass(item.status)}>
                      {item.status === 'testing' && (
                        <Loader2 className='size-4 animate-spin' />
                      )}
                      {item.status === 'success' && (
                        <Check className='size-4' />
                      )}
                      {item.status !== 'testing' &&
                        item.status !== 'success' &&
                        t(getReviewStatusLabel(item))}
                    </span>
                    <span
                      className='text-muted-foreground truncate'
                      title={item.message}
                    >
                      {item.message ||
                        (item.response_time
                          ? `${item.response_time.toFixed(2)}s`
                          : '-')}{' '}
                      {item.error_code && `(${item.error_code})`}
                    </span>
                  </div>
                ))}
                {!items.length && (
                  <div className='text-muted-foreground p-8 text-center'>
                    {t('No eligible enabled channel models')}
                  </div>
                )}
              </div>
            </ScrollArea>
          )}
          <DialogFooter className='flex-row flex-wrap justify-between gap-2'>
            <span className='text-muted-foreground text-sm'>
              {t('{{count}} selected', { count: selectedItems.length })}
            </span>
            <div className='flex flex-wrap gap-2'>
              <Button
                tone='warning'
                variant='outline'
                disabled={!selectedItems.length || loading || running}
                onClick={() => setConfirmAction('offline')}
              >
                {t('Offline selected')}
              </Button>
              <Button
                variant='destructive'
                disabled={!selectedItems.length || loading || running}
                onClick={() => setConfirmAction('delete')}
              >
                <Trash2 className='size-4' />
                {t('Delete selected permanently')}
              </Button>
            </div>
          </DialogFooter>
        </Panel>
      </Dialog>
      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title={t(confirmText.title)}
        desc={t(confirmText.desc)}
        destructive={confirmAction === 'delete'}
        isLoading={loading}
        confirmText={t(confirmText.confirm)}
        handleConfirm={applyAction}
        disabled={selectedItems.length === 0}
      >
        {error && (
          <p role='alert' className='text-destructive text-sm'>
            {error}
          </p>
        )}
        <ul className='max-h-48 space-y-1 overflow-auto text-sm'>
          {selectedItems.map((item) => (
            <li className='break-words' key={keyOf(item)}>
              #{item.channel_id} {item.channel_name} · {item.model}
            </li>
          ))}
        </ul>
      </ConfirmDialog>
    </>
  )
}
