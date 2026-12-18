import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatTimestampToDate } from '@/lib/format'

import type { ChannelModelIssue, ChannelModelOperation } from '../../api'
import { CHANNEL_TYPES } from '../../constants'
import { maintenanceIssueLabels } from '../../lib/model-maintenance'

export function MaintenanceIssueList({
  items,
}: {
  items: ChannelModelIssue[]
}) {
  const { t } = useTranslation()
  if (!items.length) {
    return (
      <p className='text-muted-foreground py-8 text-center'>
        {t('No matching issues')}
      </p>
    )
  }
  return (
    <ul className='space-y-2'>
      {items.map((item) => (
        <li
          key={[
            item.kind,
            item.model,
            item.group,
            item.channels.map((channel) => channel.id).join(','),
          ].join(':')}
          className='space-y-2 rounded-lg border p-3'
        >
          <div className='flex flex-wrap items-center gap-2'>
            <Badge variant='outline'>
              {t(maintenanceIssueLabels[item.kind] || 'Unknown')}
            </Badge>
            {item.group && (
              <Badge variant='secondary'>
                {t('Group')}: {item.group}
              </Badge>
            )}
          </div>
          {item.model && (
            <p className='font-mono text-sm break-all'>{item.model}</p>
          )}
          <details>
            <summary className='text-muted-foreground cursor-pointer text-xs'>
              {t('{{count}} channels', { count: item.channels.length })}
            </summary>
            <ul className='mt-2 space-y-1 text-xs'>
              {item.channels.map((channel) => (
                <li key={channel.id} className='break-words'>
                  #{channel.id} {channel.name} ·{' '}
                  {t(
                    CHANNEL_TYPES[channel.type as keyof typeof CHANNEL_TYPES] ||
                      'Unknown'
                  )}
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  )
}

export function MaintenanceHistoryList({
  items,
  canRestore,
  onRestore,
  onTest,
  onBlock,
}: {
  items: ChannelModelOperation[]
  canRestore: boolean
  onRestore: (operation: ChannelModelOperation) => void
  onTest?: (operation: ChannelModelOperation) => void
  onBlock?: (operation: ChannelModelOperation) => void
}) {
  const { t } = useTranslation()
  if (!items.length) {
    return (
      <p className='text-muted-foreground py-8 text-center'>
        {t('No removal history yet')}
      </p>
    )
  }
  return (
    <ul className='space-y-3'>
      {items.map((item) => (
        <li key={item.id} className='space-y-3 rounded-lg border p-3'>
          <div className='flex items-start justify-between gap-3'>
            <div className='min-w-0 space-y-1'>
              <p className='text-sm font-medium'>
                #{item.id} · {t('Operator ID')}: {item.actor_id}
              </p>
              <p className='text-muted-foreground text-xs'>
                {formatTimestampToDate(item.created_at)}
              </p>
              <div className='flex flex-wrap gap-1'>
                <Badge variant='outline'>
                  {t('{{count}} models', { count: item.models.length })}
                </Badge>
                <Badge variant='outline'>
                  {t('{{count}} channels', { count: item.channels.length })}
                </Badge>
                {item.block_sync && (
                  <Badge variant='warning'>
                    {t('Sync protection requested')}
                  </Badge>
                )}
              </div>
            </div>
            <div className='flex flex-wrap gap-2'>
              {onTest && (
                <Button
                  tone='violet'
                  variant='outline'
                  size='sm'
                  disabled={item.channels.every(
                    (channel) => !channel.removed.length
                  )}
                  onClick={() => onTest(item)}
                >
                  {t('Batch test models')}
                </Button>
              )}
              {onBlock && !item.block_sync && item.restored_at === 0 && (
                <Button
                  tone='danger'
                  variant='outline'
                  size='sm'
                  disabled={!canRestore}
                  onClick={() => onBlock(item)}
                >
                  {t('Permanently block sync')}
                </Button>
              )}
              <Button
                tone='success'
                variant='outline'
                size='sm'
                disabled={!canRestore || item.restored_at > 0}
                onClick={() => onRestore(item)}
              >
                {item.restored_at > 0 ? t('Restored') : t('Undo removal')}
              </Button>
            </div>
          </div>
          <details>
            <summary className='cursor-pointer text-sm'>
              {t('View removed models and channels')}
            </summary>
            <p className='mt-2 font-mono text-xs break-all'>
              {item.models.join(', ')}
            </p>
            <ul className='mt-2 space-y-1 text-xs'>
              {item.channels.map((channel) => (
                <li key={channel.channel_id} className='break-words'>
                  #{channel.channel_id} {channel.name}:{' '}
                  {channel.removed.join(', ')}
                </li>
              ))}
            </ul>
          </details>
          {item.restored_at > 0 && (
            <p className='text-muted-foreground text-xs'>
              {t('Restored by operator {{id}} at {{time}}', {
                id: item.restored_by,
                time: formatTimestampToDate(item.restored_at),
              })}
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}
