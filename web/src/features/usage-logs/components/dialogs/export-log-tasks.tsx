import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { useAuthStore } from '@/stores/auth-store'

import {
  cancelLogExport,
  createLogExport,
  listLogExports,
  type LogExportJob,
} from '../../api'
import type { GetLogsParams } from '../../types'

export function ExportLogTasks({
  params,
  all,
  canStart,
  downloading,
  onDownload,
}: {
  params: GetLogsParams
  all: boolean
  canStart: boolean
  downloading: boolean
  onDownload: (job: LogExportJob) => Promise<void>
}) {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const jobs = useQuery({
    queryKey: ['log-export-jobs', user?.id, user?.role, all],
    queryFn: () => listLogExports(all),
    gcTime: 0,
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.some((row) => row.status === 'running') ? 2000 : 30000,
  })
  const change = useMutation({
    mutationFn: (id: string) =>
      id ? cancelLogExport(all, id) : createLogExport(all, params),
    onError: (error) => handleServerError(error, t('Failed to export logs')),
    onSettled: () => jobs.refetch(),
  })
  const labels = {
    running: t('Running'),
    succeeded: t('Done'),
    failed: t('Failed'),
    canceled: t('Canceled'),
  }
  return (
    <section className='min-w-0 space-y-3 rounded-md border p-3 text-xs'>
      <p className='text-muted-foreground'>
        {t(
          'Exports continue after you leave. Files are available on this instance for one hour.'
        )}
      </p>
      <Button
        size='sm'
        type='button'
        disabled={
          !canStart ||
          change.isPending ||
          jobs.isPending ||
          jobs.isError ||
          jobs.data?.some((row) => row.status === 'running')
        }
        onClick={() => change.mutate('')}
      >
        {t('Start background export')}
      </Button>
      {jobs.isPending && <p role='status'>{t('Loading…')}</p>}
      {jobs.isError && (
        <p role='alert' className='text-destructive'>
          {jobs.error.message || t('Loading failed')}
        </p>
      )}
      <div className='max-h-60 divide-y overflow-y-auto'>
        {jobs.data?.map((job) => (
          <div key={job.id} className='space-y-2 py-2'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium tabular-nums'>
                {labels[job.status]} · {job.processed} / {job.total}
              </span>
              {job.status === 'running' && (
                <Button
                  size='sm'
                  variant='outline'
                  type='button'
                  disabled={change.isPending}
                  onClick={() => change.mutate(job.id)}
                >
                  {t('Cancel')}
                </Button>
              )}
              {job.status === 'succeeded' && (
                <Button
                  size='sm'
                  variant='outline'
                  type='button'
                  disabled={downloading}
                  onClick={() => void onDownload(job)}
                >
                  {t('Download')}
                </Button>
              )}
            </div>
            {job.status === 'running' && (
              <Progress
                value={
                  job.total
                    ? Math.min(100, (100 * job.processed) / job.total)
                    : 0
                }
              />
            )}
            <p className='text-muted-foreground'>
              {formatTimestampToDate(job.filter.start_timestamp)} –{' '}
              {formatTimestampToDate(job.filter.end_timestamp)}
            </p>
            <details>
              <summary className='cursor-pointer'>{t('Filters')}</summary>
              <dl className='mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 break-all'>
                {Object.entries(job.filter).map(([field, value]) => (
                  <div key={field} className='contents'>
                    <dt>{field}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
            {job.expires_at && (
              <p className='text-muted-foreground'>
                {t('Expires at')} · {formatTimestampToDate(job.expires_at)}
              </p>
            )}
            {job.error && (
              <p role='alert' className='text-destructive'>
                {t(job.error)}
              </p>
            )}
          </div>
        ))}
        {!jobs.data?.length && jobs.isSuccess && <p>{t('No data yet')}</p>}
      </div>
    </section>
  )
}
