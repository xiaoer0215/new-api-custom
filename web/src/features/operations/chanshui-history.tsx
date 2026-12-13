import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import {
  requireServerSuccess,
  getServerErrorMessage,
} from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { channelLabel } from './channel-label'

type RecordRow = {
  id: number
  channel_id: number
  name: string
  group_names: string
  model: string
  status: string
  detected_model?: string
  reason?: string
  created_at: number
}
type History = { counts: Record<string, number>; rows: RecordRow[] | null }
export function ChanshuiHistory({ channelId }: { channelId?: number }) {
  const { t, i18n } = useTranslation()
  const owner = useAuthStore((s) => s.auth.user?.id)
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['chanshui-history', owner, channelId, page],
    refetchInterval: 15000,
    queryFn: async () =>
      requireServerSuccess(
        (
          await api.get('/api/channel/quality/chanshui-history', {
            params: { page, channel_id: channelId },
          })
        ).data
      ).data as History,
  })
  const labels: Record<string, string> = {
    total: t('Total'),
    passed: t('Passed'),
    degraded: t('Quality degraded'),
    unknown: t('Audit inconclusive'),
    running: t('Running'),
    submitting: t('Running'),
  }
  const colors: Record<string, string> = {
    passed: 'text-emerald-700 dark:text-emerald-400',
    degraded: 'text-red-700 dark:text-red-400',
  }
  const data = query.data
  const rows = data?.rows ?? []
  return (
    <section className='min-w-0 space-y-3 border-y py-4'>
      <h2 className='font-semibold'>
        {t('Chanshui fingerprint audit')} · {t('History')}
      </h2>
      {query.isError && (
        <p role='alert'>
          {getServerErrorMessage(query.error)}{' '}
          <Button variant='outline' onClick={() => void query.refetch()}>
            {t('Retry')}
          </Button>
        </p>
      )}
      {query.isPending && <p>{t('Loading...')}</p>}
      {data && (
        <>
          <div className='flex flex-wrap gap-2'>
            {[
              'total',
              'passed',
              'degraded',
              'unknown',
              ...(data.counts.running ? ['running'] : []),
            ].map((k) => (
              <Badge key={k} variant='outline' className={colors[k]}>
                {labels[k]} {data.counts[k]}
              </Badge>
            ))}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                {[
                  t('Time'),
                  t('Channel'),
                  t('Model'),
                  t('Result'),
                  t('Details'),
                ].map((l) => (
                  <TableHead key={l}>{l}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    {new Date(row.created_at * 1000).toLocaleString(
                      toIntlLocale(i18n.language)
                    )}
                  </TableCell>
                  <TableCell className='max-w-64 break-words whitespace-normal'>
                    {channelLabel(row.channel_id, row.name, row.group_names)}
                  </TableCell>
                  <TableCell className='max-w-64 break-all whitespace-normal'>
                    {row.model}
                  </TableCell>
                  <TableCell>
                    <Badge variant='outline' className={colors[row.status]}>
                      {labels[row.status] ?? labels.unknown}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <details>
                      <summary className='cursor-pointer'>
                        {t('Details')}
                      </summary>
                      <div className='space-y-1 py-2 text-xs'>
                        <div>ID #{row.id}</div>
                        {row.detected_model && (
                          <div>
                            {t('Detected model: {{model}}', {
                              model: row.detected_model,
                            })}
                          </div>
                        )}
                        {row.reason && (
                          <div>
                            {t('Reason')} · {row.reason}
                          </div>
                        )}
                      </div>
                    </details>
                  </TableCell>
                </TableRow>
              ))}
              {!rows.length && (
                <TableRow>
                  <TableCell colSpan={5}>{t('No data yet')}</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {(data.counts.total > 20 || page > 1) && (
            <div className='flex items-center justify-end gap-2'>
              <Button
                size='sm'
                variant='outline'
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                {t('Previous')}
              </Button>
              {page}
              <Button
                size='sm'
                variant='outline'
                disabled={page * 20 >= data.counts.total}
                onClick={() => setPage(page + 1)}
              >
                {t('Next')}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
