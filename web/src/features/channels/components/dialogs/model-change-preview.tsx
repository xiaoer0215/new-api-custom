import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

import { CHANNEL_TYPES } from '../../constants'
import type {
  ModelChannelChange,
  ModelOfflinePreview,
  ModelRouteImpact,
} from '../../model-maintenance-api'

export function ModelChangePreview(props: {
  changes: ModelChannelChange[]
  routes: ModelRouteImpact[]
}) {
  const { t } = useTranslation()
  const [limit, setLimit] = useState(50)
  const lost = props.routes.filter(
    (route) => route.before > 0 && route.after === 0
  )
  return (
    <div className='space-y-4'>
      {lost.length > 0 && (
        <Alert variant='destructive'>
          <AlertDescription>
            {t(
              '{{count}} model-group routes will lose their last enabled channel.',
              { count: lost.length }
            )}
          </AlertDescription>
        </Alert>
      )}
      <ul className='space-y-2' aria-label={t('Affected channels')}>
        {props.changes.slice(0, limit).map((change) => (
          <li
            key={change.channel_id}
            className='space-y-2 rounded-lg border p-3'
          >
            <div className='flex flex-wrap items-center gap-2'>
              <span className='text-sm font-medium'>
                #{change.channel_id} {change.name}
              </span>
              <Badge variant='outline'>
                {t(
                  CHANNEL_TYPES[change.type as keyof typeof CHANNEL_TYPES] ||
                    'Unknown'
                )}
              </Badge>
              <Badge variant={change.status === 1 ? 'secondary' : 'outline'}>
                {change.status === 1 ? t('Enabled') : t('Disabled')}
              </Badge>
            </div>
            <p className='text-muted-foreground text-xs'>
              {t('Model count')}: {change.before_count} → {change.after_count} ·{' '}
              {t('Group')}: {change.groups.join(', ') || t('Unassigned')}
            </p>
            {change.after_count === 0 && (
              <p className='text-destructive text-xs'>
                {t('Channel will have no models')}
              </p>
            )}
            {change.clear_test_model && (
              <p className='text-destructive text-xs'>
                {t('The channel test model will be cleared')}
              </p>
            )}
            {change.routing_added > 0 && (
              <p className='text-xs'>
                {t('Routing entries to add: {{count}}', {
                  count: change.routing_added,
                })}
              </p>
            )}
            <details>
              <summary className='cursor-pointer text-xs'>
                {t('View exact changes')}
              </summary>
              {change.added.length > 0 && (
                <p className='mt-2 font-mono text-xs break-all'>
                  + {change.added.join(', ')}
                </p>
              )}
              {change.removed.length > 0 && (
                <p className='mt-2 font-mono text-xs break-all'>
                  − {change.removed.join(', ')}
                </p>
              )}
              {Object.entries(change.mapping_adds).map(([from, to]) => (
                <p key={from} className='mt-1 font-mono text-xs break-all'>
                  {t('Mapping')}: {from} → {to}
                </p>
              ))}
            </details>
          </li>
        ))}
      </ul>
      <details>
        <summary className='cursor-pointer text-sm'>
          {t('Model and group routing impact')} ({props.routes.length})
        </summary>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('Model')}</TableHead>
              <TableHead>{t('Group')}</TableHead>
              <TableHead>{t('Enabled routes before')}</TableHead>
              <TableHead>{t('Enabled routes after')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {props.routes.slice(0, limit).map((route) => (
              <TableRow key={JSON.stringify([route.model, route.group])}>
                <TableCell className='max-w-60 break-all whitespace-normal'>
                  {route.model}
                </TableCell>
                <TableCell>{route.group}</TableCell>
                <TableCell>{route.before}</TableCell>
                <TableCell
                  className={route.after === 0 ? 'text-destructive' : ''}
                >
                  {route.after}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
      {Math.max(props.changes.length, props.routes.length) > limit && (
        <Button
          size='sm'
          variant='outline'
          onClick={() => setLimit(limit + 50)}
        >
          {t('Show more')}
        </Button>
      )}
    </div>
  )
}

export function ModelOfflineImpact(props: { preview: ModelOfflinePreview }) {
  const { t } = useTranslation()
  const data = props.preview
  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap gap-2'>
        <Badge variant='outline'>
          {t('Enabled channels')}: {data.enabled_channels}
        </Badge>
        <Badge variant='outline'>
          {t('Disabled channels')}: {data.disabled_channels}
        </Badge>
        <Badge variant='outline'>
          {t('Cleared test models')}: {data.cleared_test_models}
        </Badge>
        <Badge variant='outline'>
          {t('Stale routing entries removed')}: {data.stale_routing_rows}
        </Badge>
      </div>
      <ModelChangePreview changes={data.changes} routes={data.routes} />
      {data.retained_aliases.length > 0 && (
        <Alert>
          <AlertDescription>
            <p>
              {t(
                'These published aliases remain and can still reach the same upstream model. Offlining removes exact published names only.'
              )}
            </p>
            <details>
              <summary className='cursor-pointer'>
                {t('View retained aliases')} ({data.retained_aliases.length})
              </summary>
              <ul className='mt-2 space-y-1'>
                {data.retained_aliases.map((item) => (
                  <li
                    key={`${item.channel_id}:${item.alias}`}
                    className='font-mono text-xs break-all'
                  >
                    #{item.channel_id} {item.channel_name}: {item.alias} →{' '}
                    {item.target}
                  </li>
                ))}
              </ul>
            </details>
          </AlertDescription>
        </Alert>
      )}
      {data.invalid_mapping_channels.length > 0 && (
        <p className='text-destructive text-xs'>
          {t(
            'Some mappings could not be inspected. Review these channels: {{ids}}',
            { ids: data.invalid_mapping_channels.join(', ') }
          )}
        </p>
      )}
      <p className='text-muted-foreground text-xs'>
        {t(
          'Credentials, channel status, pricing and retained alias mappings are not changed. In-flight requests are not cancelled.'
        )}
      </p>
    </div>
  )
}
