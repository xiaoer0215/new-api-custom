import { useQuery } from '@tanstack/react-query'
import { RefreshCw, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { toIntlLocale } from '@/i18n/languages'
import { getServerErrorMessage } from '@/lib/server-error-message'

import { readAccountOps, useAccountMutation } from './account-api'
import type { AlertRecord, AlertReport } from './lib/ops-alert'
import { OpsAlertSettings } from './ops-alert-settings'

export function OperationsAlerts({
  emailAvailable,
}: {
  emailAvailable: boolean
}) {
  const { t, i18n } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [kind, setKind] = useState('')
  const [state, setState] = useState('')
  const query = useQuery({
    queryKey: ['ops-alerts'],
    queryFn: () => readAccountOps<AlertReport>('account-ops/alerts'),
    refetchInterval: 60_000,
  })
  const acknowledge = useAccountMutation('ops-alerts')
  const sources: Record<string, string> = {
    channel: t('Channel health'),
    balance: t('Low balance'),
    price: t('Price protection'),
    system: t('System overload'),
    cache: t('Cache hit rate'),
    load: t('Capacity usage'),
    automation: t('Operations automation'),
  }
  const statuses: Record<string, string> = {
    active: t('Active alerts'),
    observing: t('Observing'),
    acknowledged: t('Acknowledged'),
    recovered: t('Recovered'),
  }
  function status(row: AlertRecord) {
    if (row.recovered_at) return 'recovered'
    if (row.acknowledged_at) return 'acknowledged'
    return row.raised_at ? 'active' : 'observing'
  }
  const date = (timestamp: number) =>
    new Date(timestamp * 1000).toLocaleString(toIntlLocale(i18n.language))
  const report = query.data
  const settings = report?.settings
  const records = (report?.records ?? []).filter(
    (row) => (!kind || row.kind === kind) && (!state || status(row) === state)
  )
  return (
    <section aria-label={t('Alert center')} className='min-w-0 space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap items-center gap-2'>
          <h2 className='font-semibold'>{t('Alert center')}</h2>
          {settings && (
            <Badge variant='outline'>
              {settings.enabled ? t('Enabled') : t('Disabled')}
            </Badge>
          )}
          {report && settings && settings.silent_until > report.server_time && (
            <Badge variant='secondary'>
              {t('Muted until')} · {date(settings.silent_until)}
            </Badge>
          )}
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button
            size='sm'
            variant='outline'
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw /> {t('Refresh')}
          </Button>
          <Button size='sm' onClick={() => setEditing(true)} disabled={!report}>
            <Settings2 /> {t('Alert settings')}
          </Button>
        </div>
      </div>
      {query.isError && (
        <p role='alert' className='text-destructive'>
          {getServerErrorMessage(query.error)}
        </p>
      )}
      {query.isPending && <p role='status'>{t('Loading…')}</p>}
      {report && settings && (
        <>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='flex flex-wrap items-center gap-2'>
              <NativeSelect
                aria-label={t('Type')}
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value=''>{t('All types')}</option>
                {Object.entries(sources).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label={t('Status')}
                value={state}
                onChange={(e) => setState(e.target.value)}
              >
                <option value=''>{t('All statuses')}</option>
                {Object.entries(statuses).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <p className='text-muted-foreground text-xs tabular-nums'>
              {t('Load warning (%)')} · {settings.load_percent}% ·{' '}
              {t('Cache hit rate')} {settings.cache_percent}%
            </p>
          </div>
          {settings.enabled && settings.email && !emailAvailable && (
            <p role='alert' className='text-destructive text-sm'>
              {t('Configure and enable the notification email first.')}
            </p>
          )}
          <ul className='bg-card min-w-0 divide-y rounded-md border'>
            {records.map((row) => (
              <li
                className='flex min-w-0 flex-wrap items-center justify-between gap-3 p-3 text-sm sm:p-4'
                key={row.id}
              >
                <div className='min-w-0 flex-1 basis-64 space-y-2'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <Badge
                      variant={
                        row.critical && !row.recovered_at
                          ? 'destructive'
                          : 'secondary'
                      }
                    >
                      {row.critical ? t('Critical') : t('Warning')}
                    </Badge>
                    <span className='font-medium'>
                      {sources[row.kind] ?? row.kind}
                    </span>
                    <span className='text-muted-foreground break-all'>
                      {row.target}
                      {row.channel_id > 0 && ` #${row.channel_id}`}
                    </span>
                  </div>
                  {row.unit && (
                    <p className='text-xs break-all tabular-nums'>
                      {t('Current')} {Number(row.reading.toPrecision(5))}{' '}
                      {row.unit} · {t('Threshold')} {row.threshold} {row.unit}
                    </p>
                  )}
                  <p className='text-muted-foreground text-xs tabular-nums'>
                    {date(row.started_at)} —{' '}
                    {date(row.recovered_at || row.last_at)}
                    {' · '}
                    {Math.floor((row.last_at - row.started_at) / 60)}{' '}
                    {t('Minutes')}
                  </p>
                  {row.acknowledged_by > 0 && (
                    <p className='text-muted-foreground text-xs'>
                      {t('Acknowledged')} · #{row.acknowledged_by} ·{' '}
                      {date(row.acknowledged_at)}
                    </p>
                  )}
                  {(row.email_state === 'failed' ||
                    row.recovery_email === 'failed') && (
                    <p className='text-destructive text-xs'>
                      {t('Email delivery failed')}
                    </p>
                  )}
                </div>
                <div className='flex flex-wrap items-center gap-2'>
                  <Badge variant='outline'>{statuses[status(row)]}</Badge>
                  {!row.recovered_at && !row.acknowledged_at && (
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={acknowledge.isPending}
                      onClick={() =>
                        acknowledge.mutate({
                          method: 'post',
                          path: `account-ops/alerts/${row.id}/ack`,
                        })
                      }
                    >
                      {t('Acknowledge')}
                    </Button>
                  )}
                </div>
              </li>
            ))}
            {!records.length && (
              <li className='text-muted-foreground p-8 text-center text-sm'>
                {t('No alerts')}
              </li>
            )}
          </ul>
          {editing && (
            <OpsAlertSettings
              report={report}
              emailAvailable={emailAvailable}
              onClose={() => setEditing(false)}
            />
          )}
        </>
      )}
    </section>
  )
}
