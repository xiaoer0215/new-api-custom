import { useTranslation } from 'react-i18next'

import { formatTimestamp } from '@/features/subscriptions/lib'
import { formatQuota } from '@/lib/format'

import type { BatchChange, BatchResult } from '../../lib/admin-batch'

export function AdminBatchResults({
  batch,
  change,
  executed,
}: {
  batch: BatchResult
  change: BatchChange
  executed: boolean
}) {
  const { t } = useTranslation()
  const labels = {
    concurrency_limit: t('Concurrent requests'),
    rate_limit_rpm: t('Requests per minute'),
    access_restricted: t('Restrict account access'),
    block_topup: t('Block top-ups'),
  }
  const errors: Record<string, string> = {
    forbidden: t('Insufficient permissions'),
    duplicate: t('Already subscribed to this plan'),
    inactive: t('Plan or subscription is inactive'),
    limit: t('Plan purchase limit reached'),
    changed: t('Data changed. Preview again.'),
    missing: t('Record not found'),
    invalid: t('Invalid parameters'),
    failed: t('Operation failed'),
    cache: t('Saved. Retry to refresh the cache.'),
  }
  const value = (v: number | boolean | undefined) => {
    if (typeof v === 'boolean') return v ? t('Enabled') : t('Disabled')
    return v === 0 ? t('Unlimited') : v
  }
  const success = batch.items.filter((item) => !item.error).length
  const readyLabel = executed ? t('Success') : t('Ready')
  return (
    <div className='min-w-0 space-y-3'>
      <div
        className='flex flex-wrap justify-between gap-2 text-xs'
        role='status'
      >
        <span className='text-muted-foreground break-all'>
          {t('Batch ID')} · {batch.batch_id}
        </span>
        <span>
          {readyLabel} {success} / {batch.items.length}
        </span>
      </div>
      <ul className='max-h-[50dvh] divide-y overflow-y-auto overscroll-contain rounded-md border'>
        {batch.items.map((item) => (
          <li
            key={item.target_id}
            className='grid min-w-0 gap-1 p-3 break-words'
          >
            <div className='flex flex-wrap justify-between gap-2'>
              <div className='font-medium break-all'>
                {item.username} #{item.user_id || item.target_id}
                {item.plan && (
                  <span className='text-muted-foreground'> · {item.plan}</span>
                )}
                {change.action !== 'limits' && change.action !== 'grant' && (
                  <span>
                    {' '}
                    · {t('Subscription')} #{item.target_id}
                  </span>
                )}
              </div>
              <span
                className={
                  item.error ? 'text-destructive' : 'text-muted-foreground'
                }
              >
                {item.error
                  ? errors[item.error] || t('Operation failed')
                  : readyLabel}
              </span>
            </div>
            {item.before &&
              change.action === 'limits' &&
              (Object.keys(item.before) as (keyof typeof labels)[]).map(
                (field) => (
                  <div key={field} className='text-sm'>
                    {labels[field]} · {value(item.before?.[field])} →{' '}
                    {value(change.limits[field])}
                  </div>
                )
              )}
            {change.action === 'reset' && !item.error && (
              <div>
                {t('Used Quota')} · {formatQuota(item.used ?? 0)} →{' '}
                {formatQuota(0)}
              </div>
            )}
            {item.old_end || item.new_end ? (
              <div className='tabular-nums'>
                {t('End time')} ·{' '}
                {item.old_end ? formatTimestamp(item.old_end) : '—'}
                {!item.error && item.new_end
                  ? ` → ${formatTimestamp(item.new_end)}`
                  : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
