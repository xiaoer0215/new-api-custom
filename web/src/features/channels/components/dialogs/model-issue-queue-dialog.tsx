import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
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
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { formatTimestampToDate } from '@/lib/format'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { maintenanceIssueLabels } from '../../lib/model-maintenance'
import {
  getModelIssueQueue,
  reviewModelIssues,
} from '../../model-maintenance-api'

export function ModelIssueQueueDialog(props: {
  onClose: () => void
  onOpenBatch: (models: string[]) => void
  onEditChannel: (id: number) => Promise<void>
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
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('pending')
  const [kind, setKind] = useState('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [action, setAction] = useState<'pending' | 'ignored' | null>(null)
  const [note, setNote] = useState('')
  const [failure, setFailure] = useState('')
  const queue = useQuery({
    queryKey: ['channel-model-maintenance', 'queue'],
    queryFn: getModelIssueQueue,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const mutation = useMutation({
    mutationFn: reviewModelIssues,
    retry: false,
    onSuccess: (result) => {
      toast.success(
        t('Updated {{count}} issue records.', { count: result.count })
      )
      setSelected(new Set())
      setAction(null)
      setFailure('')
      setNote('')
      void client.invalidateQueries({ queryKey: ['channel-model-maintenance'] })
    },
    onError: (error) => setFailure(getServerErrorMessage(error)),
  })
  const edit = useMutation({
    mutationFn: (id: number) => props.onEditChannel(id),
    onError: (error) => setFailure(getServerErrorMessage(error)),
  })
  const needle = search.toLowerCase().trim()
  const filtered = (queue.data?.items || []).filter(
    (item) =>
      (status === 'all' || item.review.status === status) &&
      (kind === 'all' || item.kind === kind) &&
      [
        item.model,
        item.group,
        ...item.channels.map((channel) => `${channel.name} ${channel.id}`),
      ].some((value) => value.toLowerCase().includes(needle))
  )
  const chosen = (queue.data?.items || []).filter((item) =>
    selected.has(item.id)
  )
  const models = [...new Set(chosen.map((item) => item.model).filter(Boolean))]
  const pages = Math.max(1, Math.ceil(filtered.length / 50))
  const currentPage = Math.min(page, pages)
  const busy = mutation.isPending || edit.isPending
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
            <DialogTitle>{t('Model issue queue')}</DialogTitle>
            <DialogDescription>
              {t(
                'Prioritize configuration issues and last-detected upstream removals. Refresh after repairs to remove resolved items automatically.'
              )}
            </DialogDescription>
          </DialogHeader>
          <div className='flex flex-wrap gap-2'>
            <Badge variant='warning'>
              {t('Pending')}: {queue.data?.pending ?? '—'}
            </Badge>
            <Badge variant='outline'>
              {t('Ignored')}: {queue.data?.ignored ?? '—'}
            </Badge>
            <Badge variant='secondary'>
              {t('{{count}} selected', { count: chosen.length })}
            </Badge>
          </div>
          <div className='flex flex-wrap gap-2'>
            <Input
              className='min-w-48 flex-1'
              aria-label={t('Search maintenance records')}
              placeholder={t('Search maintenance records')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(String(value))
                setPage(1)
              }}
            >
              <SelectTrigger className='w-36' aria-label={t('Review status')}>
                <SelectValue>
                  {t(
                    (
                      { pending: 'Pending', ignored: 'Ignored' } as Record<
                        string,
                        string
                      >
                    )[status] || 'All'
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value='pending'>{t('Pending')}</SelectItem>
                  <SelectItem value='ignored'>{t('Ignored')}</SelectItem>
                  <SelectItem value='all'>{t('All')}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select
              value={kind}
              onValueChange={(value) => {
                setKind(String(value))
                setPage(1)
              }}
            >
              <SelectTrigger className='w-56' aria-label={t('Issue type')}>
                <SelectValue>
                  {kind === 'all'
                    ? t('All issue types')
                    : t(maintenanceIssueLabels[kind] || 'Unknown')}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value='all'>{t('All issue types')}</SelectItem>
                  {Object.entries(maintenanceIssueLabels).map(
                    ([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {t(label)}
                      </SelectItem>
                    )
                  )}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Button
              variant='outline'
              disabled={busy || queue.isFetching}
              onClick={() => {
                setSelected(new Set())
                setFailure('')
                void queue.refetch()
              }}
            >
              {t('Refresh')}
            </Button>
          </div>
          <div className='flex flex-wrap gap-2'>
            <Button
              variant='outline'
              size='sm'
              disabled={
                !canWrite || busy || !filtered.length || filtered.length > 1000
              }
              onClick={() =>
                setSelected(new Set(filtered.map((item) => item.id)))
              }
            >
              {t('Select filtered issues')}
            </Button>
            <Button
              variant='ghost'
              size='sm'
              disabled={busy}
              onClick={() => setSelected(new Set())}
            >
              {t('Clear selection')}
            </Button>
            <Button
              variant='outline'
              size='sm'
              disabled={!canWrite || busy || !chosen.length}
              onClick={() => {
                setFailure('')
                setAction('ignored')
              }}
            >
              {t('Ignore selected issues')}
            </Button>
            <Button
              variant='outline'
              size='sm'
              disabled={!canWrite || busy || !chosen.length}
              onClick={() => {
                setFailure('')
                setAction('pending')
              }}
            >
              {t('Return to pending')}
            </Button>
            <Button
              size='sm'
              disabled={!canWrite || busy || !models.length}
              onClick={() => props.onOpenBatch(models)}
            >
              {t('Add back or migrate selected models')}
            </Button>
          </div>
          {!canWrite && (
            <p className='text-muted-foreground text-xs'>
              {t('Read-only access. Changes require channel write permission.')}
            </p>
          )}
          {(failure || queue.isError) && (
            <Alert variant='destructive'>
              <AlertDescription>
                {failure || getServerErrorMessage(queue.error)}
              </AlertDescription>
            </Alert>
          )}
          <div
            className='min-h-0 flex-1 overflow-y-auto overscroll-contain'
            aria-label={t('Model issue records')}
          >
            {queue.isPending && <Skeleton className='h-48 w-full' />}
            {!queue.isPending && !queue.isError && !filtered.length && (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{t('No matching issues')}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
            <ul className='space-y-3'>
              {!queue.isError &&
                filtered
                  .slice((currentPage - 1) * 50, currentPage * 50)
                  .map((item) => (
                    <li
                      key={item.id}
                      className='flex items-start gap-3 rounded-lg border p-3'
                    >
                      <Checkbox
                        aria-label={`${t(maintenanceIssueLabels[item.kind] || 'Unknown')}: ${item.model || item.channels.map((channel) => channel.name).join(', ')} ${item.group}`}
                        checked={selected.has(item.id)}
                        disabled={
                          !canWrite ||
                          busy ||
                          (!selected.has(item.id) && selected.size >= 1000)
                        }
                        onCheckedChange={(checked) =>
                          setSelected((previous) => {
                            const next = new Set(previous)
                            if (checked) {
                              next.add(item.id)
                            } else {
                              next.delete(item.id)
                            }
                            return next
                          })
                        }
                      />
                      <div className='min-w-0 flex-1 space-y-2'>
                        <div className='flex flex-wrap gap-2'>
                          <Badge
                            variant={
                              item.severity === 'high'
                                ? 'destructive'
                                : 'outline'
                            }
                          >
                            {item.severity === 'high'
                              ? t('High priority')
                              : t('Review required')}
                          </Badge>
                          <Badge variant='outline'>
                            {t(maintenanceIssueLabels[item.kind] || 'Unknown')}
                          </Badge>
                          <Badge
                            variant={
                              item.review.status === 'ignored'
                                ? 'secondary'
                                : 'warning'
                            }
                          >
                            {item.review.status === 'ignored'
                              ? t('Ignored')
                              : t('Pending')}
                          </Badge>
                        </div>
                        <p className='font-mono text-sm break-all'>
                          {item.model || '—'}{' '}
                          {item.group && (
                            <span className='text-muted-foreground'>
                              · {item.group}
                            </span>
                          )}
                        </p>
                        <details>
                          <summary className='cursor-pointer text-xs'>
                            {t('{{count}} channels', {
                              count: item.channels.length,
                            })}
                          </summary>
                          <ul className='mt-2 space-y-1'>
                            {item.channels.map((channel) => (
                              <li
                                key={channel.id}
                                className='flex items-center justify-between gap-3 text-xs'
                              >
                                <span className='break-words'>
                                  #{channel.id} {channel.name}
                                </span>
                                <Button
                                  size='sm'
                                  variant='ghost'
                                  disabled={!canWrite || busy}
                                  onClick={() => edit.mutate(channel.id)}
                                >
                                  {t('Edit channel')}
                                </Button>
                              </li>
                            ))}
                          </ul>
                        </details>
                        {item.review.note && (
                          <p className='text-muted-foreground text-xs break-words'>
                            {t('Review note')}: {item.review.note}
                          </p>
                        )}
                        {item.review.updated_at > 0 && (
                          <p className='text-muted-foreground text-xs'>
                            {t('Operator ID')}: {item.review.actor_id} ·{' '}
                            {formatTimestampToDate(item.review.updated_at)}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
            </ul>
          </div>
          <div className='flex items-center justify-between gap-2'>
            <span className='text-muted-foreground text-xs'>
              {t('Page {{page}} of {{total}}', {
                page: currentPage,
                total: pages,
              })}
            </span>
            <div className='flex gap-2'>
              <Button
                variant='outline'
                size='sm'
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
              >
                {t('Previous')}
              </Button>
              <Button
                variant='outline'
                size='sm'
                disabled={currentPage === pages}
                onClick={() => setPage(currentPage + 1)}
              >
                {t('Next')}
              </Button>
            </div>
          </div>
          <DialogFooter>
            {!props.embedded && (
              <Button variant='outline' disabled={busy} onClick={props.onClose}>
                {t('Close')}
              </Button>
            )}
          </DialogFooter>
        </Panel>
      </Dialog>
      <ConfirmDialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setAction(null)
        }}
        title={
          action === 'ignored'
            ? t('Ignore selected issues')
            : t('Return to pending')
        }
        desc={t(
          'This updates review status only. Models, channels and routing will not change.'
        )}
        confirmText={t('Confirm')}
        isLoading={mutation.isPending}
        disabled={!canWrite || !chosen.length}
        handleConfirm={() => {
          if (action && canWrite) {
            mutation.mutate({
              ids: chosen.map((item) => item.id),
              status: action,
              note,
            })
          }
        }}
      >
        <Label htmlFor='model-issue-note'>{t('Review note')}</Label>
        <Input
          id='model-issue-note'
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          disabled={mutation.isPending}
        />
        {failure && (
          <Alert variant='destructive'>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        )}
      </ConfirmDialog>
    </>
  )
}
