import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { AdminBatchDialog } from '@/features/users/components/dialogs/admin-batch-dialog'
import { formatQuota } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getAdminSubscriptions } from '../api'
import { formatTimestamp } from '../lib'
import { useSubscriptions } from './subscriptions-provider'

export function SubscriberList() {
  const { t } = useTranslation()
  const { refreshTrigger } = useSubscriptions()
  const [draft, setDraft] = useState('')
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<number[]>([])
  const [batch, setBatch] = useState<number[]>()
  const pageSize = 20
  const query = useQuery({
    queryKey: ['admin-subscribers', refreshTrigger, keyword, status, page],
    queryFn: async () => {
      const result = requireServerSuccess(
        await getAdminSubscriptions({
          p: page,
          page_size: pageSize,
          keyword,
          status,
        })
      )
      return result.data ?? { items: [], total: 0 }
    },
  })
  const total = query.data?.total ?? 0
  const active = (query.data?.items ?? [])
    .filter((item) => item.effective_status === 'active')
    .map((item) => item.id)
  const checked = active.filter((id) => selected.includes(id))
  const statuses: Record<string, string> = {
    active: t('Active'),
    expired: t('Expired'),
    cancelled: t('Cancelled'),
  }
  const sources: Record<string, string> = {
    admin: t('Admin assignment'),
    order: t('Online payment'),
    balance: t('Balance'),
  }
  return (
    <section
      className='min-w-0 space-y-4 rounded-xl border p-4'
      aria-labelledby='subscriber-list-title'
    >
      <div>
        <h3 id='subscriber-list-title' className='font-semibold'>
          {t('User subscriptions')}
        </h3>
        <p className='text-muted-foreground mt-1 text-sm'>
          {t('View subscribed plans, validity and quota usage for all users.')}
        </p>
      </div>
      <form
        className='flex flex-wrap gap-2'
        onSubmit={(event) => {
          event.preventDefault()
          setSelected([])
          setKeyword(draft.trim())
          setPage(1)
        }}
      >
        <Input
          className='w-full sm:w-80'
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label={t('Search users or plans')}
          placeholder={t('Search users or plans')}
        />
        <select
          className='bg-background h-9 rounded-md border px-3 text-sm'
          aria-label={t('Subscription status')}
          value={status}
          onChange={(event) => {
            setSelected([])
            setStatus(event.target.value)
            setPage(1)
          }}
        >
          <option value=''>{t('All statuses')}</option>
          <option value='active'>{t('Active')}</option>
          <option value='expired'>{t('Expired')}</option>
          <option value='cancelled'>{t('Cancelled')}</option>
        </select>
        <Button type='submit' variant='outline'>
          {t('Search')}
        </Button>
        <Button
          type='button'
          variant='ghost'
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          {t('Refresh')}
        </Button>
        {checked.length > 0 && (
          <Button type='button' onClick={() => setBatch(checked)}>
            {t('Batch subscriptions')} ({checked.length})
          </Button>
        )}
      </form>
      {batch && (
        <AdminBatchDialog
          mode='subscriptions'
          ids={batch}
          onClose={() => {
            setBatch(undefined)
            setSelected([])
          }}
        />
      )}
      {query.isError ? (
        <div role='alert' className='text-destructive text-sm'>
          {t('Failed to load subscriptions')}
          <Button variant='link' onClick={() => void query.refetch()}>
            {t('Retry')}
          </Button>
        </div>
      ) : (
        <div
          className='overflow-x-auto rounded-lg border'
          aria-busy={query.isFetching}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className='w-9'>
                  <Checkbox
                    aria-label={t('Select all')}
                    disabled={!active.length}
                    checked={
                      active.length > 0 && checked.length === active.length
                    }
                    indeterminate={
                      checked.length > 0 && checked.length < active.length
                    }
                    onCheckedChange={(on) => setSelected(on ? active : [])}
                  />
                </TableHead>
                <TableHead>{t('User')}</TableHead>
                <TableHead>{t('Plan')}</TableHead>
                <TableHead>{t('Status')}</TableHead>
                <TableHead>{t('Start')}</TableHead>
                <TableHead>{t('End')}</TableHead>
                <TableHead>{t('Used / Total quota')}</TableHead>
                <TableHead>{t('Source')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.isPending && (
                <TableRow>
                  <TableCell colSpan={8} className='py-8 text-center'>
                    {t('Loading...')}
                  </TableCell>
                </TableRow>
              )}
              {!query.isPending && !query.data?.items.length && (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className='text-muted-foreground py-8 text-center'
                  >
                    {t('No subscriptions found')}
                  </TableCell>
                </TableRow>
              )}
              {query.data?.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Checkbox
                      aria-label={`${t('Select row')} #${item.id}`}
                      disabled={item.effective_status !== 'active'}
                      checked={checked.includes(item.id)}
                      onCheckedChange={(on) =>
                        setSelected((previous) =>
                          on
                            ? [...previous, item.id]
                            : previous.filter((id) => id !== item.id)
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <div className='max-w-56 font-medium break-all'>
                      {item.display_name || item.username || `#${item.user_id}`}
                    </div>
                    <div className='text-muted-foreground text-xs'>
                      #{item.user_id} {item.username}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className='max-w-64 break-all'>
                      {item.plan_title || `#${item.plan_id}`}
                    </div>
                    <div className='text-muted-foreground text-xs'>
                      #{item.plan_id}
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      label={
                        statuses[item.effective_status] ?? item.effective_status
                      }
                      variant={
                        item.effective_status === 'active'
                          ? 'success'
                          : 'neutral'
                      }
                      copyable={false}
                    />
                  </TableCell>
                  <TableCell className='whitespace-nowrap'>
                    {formatTimestamp(item.start_time)}
                  </TableCell>
                  <TableCell className='whitespace-nowrap'>
                    {formatTimestamp(item.end_time)}
                  </TableCell>
                  <TableCell className='whitespace-nowrap'>
                    {formatQuota(item.amount_used)} /{' '}
                    {item.amount_total > 0
                      ? formatQuota(item.amount_total)
                      : t('Unlimited')}
                  </TableCell>
                  <TableCell className='whitespace-nowrap'>
                    {sources[item.source] ?? item.source}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className='flex flex-wrap items-center justify-between gap-2 text-sm'>
        <span className='text-muted-foreground'>
          {t('Total records: {{count}}', { count: total })}
        </span>
        <div className='flex items-center gap-3'>
          <Button
            variant='outline'
            size='sm'
            disabled={page === 1 || query.isFetching}
            onClick={() => {
              setSelected([])
              setPage(page - 1)
            }}
          >
            {t('Previous')}
          </Button>
          <span>
            {page} / {Math.max(1, Math.ceil(total / pageSize))}
          </span>
          <Button
            variant='outline'
            size='sm'
            disabled={
              page * pageSize >= total || query.isFetching || query.isError
            }
            onClick={() => {
              setSelected([])
              setPage(page + 1)
            }}
          >
            {t('Next')}
          </Button>
        </div>
      </div>
    </section>
  )
}
