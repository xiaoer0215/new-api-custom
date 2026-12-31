import { useTranslation } from 'react-i18next'

import { formatBytes } from '@/lib/format'

import type { LogCleanupTask } from '../types'
import type { useLogCleanupPreview } from './use-log-cleanup-preview'

export function LogCleanupEstimate({
  query,
  date,
}: {
  query: ReturnType<typeof useLogCleanupPreview>
  date: string
}) {
  const { t } = useTranslation()
  if (query.isError) {
    return (
      <p role='alert' className='text-destructive text-sm'>
        {query.error.message || t('Loading failed')}
      </p>
    )
  }
  if (query.isFetching || !query.data) {
    return <p role='status'>{t('Loading…')}</p>
  }
  const { expected_rows, estimated_bytes } = query.data
  return (
    <div className='space-y-1 rounded-md border p-3 text-xs'>
      <p className='font-medium tabular-nums'>
        {expected_rows
          ? t('Estimated log rows: {{rows}} · Data size: {{size}}', {
              rows: expected_rows.toLocaleString(),
              size: formatBytes(estimated_bytes),
            })
          : t('No log entries matched the selected time.')}
      </p>
      <p>{t('Keep all entries from {{date}} onward.', { date })}</p>
      <p className='text-muted-foreground'>
        {t(
          'Size is estimated from sampled entries. The database may reuse space internally. Disk space released is unknown.'
        )}
      </p>
    </div>
  )
}

export function LogCleanupSummary({ task }: { task: LogCleanupTask }) {
  const { t } = useTranslation()
  if (!task.payload?.expected_rows || !task.result) return null
  return (
    <p className='mt-2 text-xs tabular-nums'>
      {t(
        'Estimated {{expected}} · Deleted {{deleted}} · Difference {{difference}}',
        {
          expected: task.payload.expected_rows,
          deleted: task.result.deleted_count,
          difference:
            task.result.count_difference ??
            task.result.deleted_count - task.payload.expected_rows,
        }
      )}
    </p>
  )
}
