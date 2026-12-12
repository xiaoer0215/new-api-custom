import { Link } from '@tanstack/react-router'
import { Activity, CheckCircle2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { ChannelMonitorFailedChannel } from '@/features/channel-monitor/types'

export function AttentionList({
  rows,
  loading,
  failed,
  limit,
}: {
  rows: ChannelMonitorFailedChannel[]
  loading: boolean
  failed: boolean
  limit?: number
}) {
  const { t } = useTranslation()
  let message = t('No data')
  if (loading) message = t('Loading…')
  else if (failed) message = t('Failed to load')
  return (
    <Card className='gap-0 overflow-hidden py-0'>
      <header className='flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3'>
        <h3 className='flex items-center gap-2 text-sm font-semibold'>
          <Activity className='text-primary size-4' />
          {t('Channels needing attention')}
          {!loading && !failed && (
            <Badge variant='secondary'>{rows.length}</Badge>
          )}
        </h3>
        {limit && (
          <Button
            size='sm'
            variant='ghost'
            render={
              <Link to='/admin/account-ops' search={{ section: 'records' }} />
            }
          >
            {t('View details')}
          </Button>
        )}
      </header>
      {loading || failed || !rows.length ? (
        <div
          role='status'
          className='text-muted-foreground flex items-center justify-center gap-2 px-4 py-8 text-sm'
        >
          {!loading && !failed && <CheckCircle2 className='size-4' />}
          {message}
        </div>
      ) : (
        <ul className='divide-y'>
          {rows.slice(0, limit ?? rows.length).map((row) => (
            <li
              key={row.channel_id}
              className='flex items-center gap-3 px-4 py-3'
            >
              <Badge variant={row.status === 'red' ? 'destructive' : 'outline'}>
                #{row.channel_id}
              </Badge>
              <div className='min-w-0 flex-1'>
                <p className='truncate text-sm font-medium'>
                  {row.channel_name}
                </p>
                <p
                  className='text-muted-foreground truncate text-xs'
                  title={row.last_error}
                >
                  {row.last_error || row.error_models?.join(', ') || '—'}
                </p>
              </div>
              <span className='text-muted-foreground shrink-0 text-xs'>
                {t('Success rate')} ·{' '}
                {row.total_count ? `${row.success_rate.toFixed(1)}%` : '—'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
