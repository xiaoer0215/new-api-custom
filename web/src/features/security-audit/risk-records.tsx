import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import { AuditFailure } from './risk-control'
import { MODE_LABELS, type AuditConfig, type AuditEvent } from './types'

export function RiskRecords(props: {
  items: AuditEvent[]
  config: AuditConfig
  total: number
  filters: Record<string, string>
  page: number
  pageSize: number
  loading: boolean
  failed: boolean
  onFilters: (filters: Record<string, string>) => void
  onPage: (page: number) => void
  onPageSize: (size: number) => void
  onDetail: (id: number) => void
  onRefresh: () => void
}) {
  const { t } = useTranslation()
  const filter = (key: string, value: string) =>
    props.onFilters({ ...props.filters, [key]: value })
  const groups = [
    ...new Set(
      [
        ...props.config.groups,
        ...props.items.map((item) => item.group),
        props.filters.group,
      ].filter(Boolean)
    ),
  ]
  const endpoints = [
    ...new Set(
      [
        '/v1/chat/completions',
        '/v1/responses',
        '/v1/messages',
        ...props.items.map((item) => item.endpoint),
        props.filters.endpoint,
      ].filter(Boolean)
    ),
  ]
  return (
    <section className='risk-card risk-records'>
      <header className='flex items-center justify-between gap-3'>
        <div>
          <h2>{t('Audit events')}</h2>
          <p>{t('Review flagged, blocked, failed and sampled requests.')}</p>
        </div>
        <Button
          variant='outline'
          disabled={props.loading}
          onClick={props.onRefresh}
        >
          {t('Reload')}
        </Button>
      </header>
      <div className='risk-record-filters'>
        <p className='risk-filter-hint'>
          {t('Model scope')} · {t(MODE_LABELS[props.config.model_filter])}
          {props.config.models.length > 0
            ? ` · ${props.config.models.join(', ')}`
            : ''}
        </p>
        <div className='risk-filter-row'>
          <select
            aria-label={t('Decision')}
            className='risk-input'
            value={props.filters.decision ?? ''}
            onChange={(event) => filter('decision', event.target.value)}
          >
            <option value=''>{t('All results')}</option>
            {['pass', 'flag', 'critical', 'error'].map((value) => (
              <option key={value} value={value}>
                {t(MODE_LABELS[value])}
              </option>
            ))}
          </select>
          <select
            aria-label={t('Group')}
            className='risk-input'
            value={props.filters.group ?? ''}
            onChange={(event) => filter('group', event.target.value)}
          >
            <option value=''>{t('All groups')}</option>
            {groups.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
          <select
            aria-label={t('Request endpoint')}
            className='risk-input'
            value={props.filters.endpoint ?? ''}
            onChange={(event) => filter('endpoint', event.target.value)}
          >
            <option value=''>{t('All endpoints')}</option>
            {endpoints.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
          <input
            className='risk-input'
            type='search'
            aria-label={t('Search user, API key or request ID')}
            placeholder={t('Search user, API key or request ID')}
            value={props.filters.search ?? ''}
            onChange={(event) => filter('search', event.target.value)}
          />
          {['start_time', 'end_time'].map((key) => (
            <input
              key={key}
              className='risk-input'
              type='datetime-local'
              aria-label={t(key === 'start_time' ? 'Start time' : 'End time')}
              value={props.filters[key] ?? ''}
              onChange={(event) => filter(key, event.target.value)}
            />
          ))}
        </div>
      </div>
      {props.failed && (
        <p role='alert' className='risk-error'>
          {t('Unable to load audit events')}
        </p>
      )}
      <div className='overflow-x-auto'>
        <table className='w-full text-left'>
          <thead>
            <tr>
              {[
                'Time',
                'Group',
                'User',
                'API key ID',
                'Request endpoint',
                'Decision',
                'Highest score',
                'Audit action',
                'Latency milliseconds',
                'Input summary',
              ].map((title) => (
                <th className='px-4 py-3' key={title}>
                  {t(title)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.items.map((event) => {
              let result: {
                scores?: Record<string, number | null>
                http_status?: number
              } = {}
              try {
                result = JSON.parse(event.result)
              } catch {
                /* Older records may not contain a structured result. */
              }
              const scores = Object.values(result.scores ?? {}).filter(
                (score): score is number =>
                  typeof score === 'number' && Number.isFinite(score)
              )
              const highest = scores.length
                ? Math.max(...scores).toFixed(3)
                : '—'
              return (
                <tr key={event.id} className='border-t'>
                  <td className='px-4 py-3 whitespace-nowrap'>
                    {new Date(event.created_at * 1000).toLocaleString()}
                  </td>
                  <td className='px-4 py-3'>{event.group}</td>
                  <td className='px-4 py-3'>
                    {event.username || event.user_id}
                  </td>
                  <td className='px-4 py-3'>{event.api_key_id}</td>
                  <td className='px-4 py-3'>{event.endpoint}</td>
                  <td className='px-4 py-3'>
                    <span
                      className={`risk-decision risk-decision-${event.decision}`}
                    >
                      {t(MODE_LABELS[event.decision] ?? event.decision)}
                    </span>
                    {event.error_code && (
                      <AuditFailure
                        code={event.error_code}
                        status={result.http_status}
                      />
                    )}
                  </td>
                  <td className='px-4 py-3'>{highest}</td>
                  <td className='px-4 py-3'>
                    {t(event.action || 'Unknown')}
                    {event.auto_banned && <p>{t('Automatically banned')}</p>}
                  </td>
                  <td className='px-4 py-3 whitespace-nowrap'>
                    {event.latency_ms} ms
                  </td>
                  <td className='px-4 py-3'>
                    <p className='max-w-48 truncate'>{event.preview}</p>
                    <Button
                      variant='ghost'
                      size='sm'
                      onClick={() => props.onDetail(event.id)}
                    >
                      {t('Details')}
                    </Button>
                  </td>
                </tr>
              )
            })}
            {!props.items.length && (
              <tr>
                <td colSpan={10} className='risk-empty'>
                  {t(props.loading ? 'Loading...' : 'No audit events')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <footer className='flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3'>
        <span>
          {t('Total')}: {props.total}
        </span>
        <div className='flex items-center gap-3'>
          <select
            className='risk-input'
            aria-label={t('Events per page')}
            value={props.pageSize}
            onChange={(event) => props.onPageSize(Number(event.target.value))}
          >
            {[20, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <Button
            variant='outline'
            disabled={props.page <= 1 || props.loading}
            onClick={() => props.onPage(props.page - 1)}
          >
            {t('Previous')}
          </Button>
          <span>{props.page}</span>
          <Button
            variant='outline'
            disabled={
              props.page * props.pageSize >= props.total || props.loading
            }
            onClick={() => props.onPage(props.page + 1)}
          >
            {t('Next')}
          </Button>
        </div>
      </footer>
    </section>
  )
}
