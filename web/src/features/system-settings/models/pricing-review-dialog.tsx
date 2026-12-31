import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import {
  reviewRoute,
  type AuditBatch,
  type PricingReview,
  type PricingRoute,
} from './pricing-review'

const pageSize = 25
type Edit = { onEdit: (name: string) => void }

function IntegrityRows({
  review,
  search,
  onEdit,
}: Edit & { review: PricingReview; search: string }) {
  const { t } = useTranslation()
  const [limit, setLimit] = useState(pageSize)
  const statuses = {
    missing: t('No price set'),
    conflict: t('Conflict'),
    custom: t('Review the expression'),
    configured: '',
  }
  const fields = new Map([
    ['p', t('Input')],
    ['c', t('Output')],
    ['cr', t('Cache read')],
    ['cc', t('Cache write')],
    ['fixed', t('Per request')],
  ])
  const candidates = review.routes.filter((route: PricingRoute) =>
    [route.group, route.model, route.mapped, String(route.channel_id)].some(
      (value) => value.toLowerCase().includes(search)
    )
  )
  if (!candidates.length) return <p>{t('No results found.')}</p>
  return (
    <>
      {candidates.slice(0, limit).map((route) => {
        const { status, rows, expression } = reviewRoute(route, review)
        return (
          <section
            key={JSON.stringify([route.channel_id, route.group, route.model])}
            className='space-y-2 border-b py-3'
          >
            <div className='flex items-start gap-2'>
              <div className='min-w-0 flex-1'>
                <b>
                  {route.group} · {route.model}
                </b>
                <p className='text-muted-foreground'>
                  #{route.channel_id} → {route.mapped || '—'} ·{' '}
                  {t('Group ratio')} {route.group_ratio}× ·{' '}
                  {route.published ? t('Published') : t('Not listed')}
                </p>
              </div>
              <Button
                type='button'
                variant='outline'
                size='sm'
                onClick={() => onEdit(route.model)}
              >
                {t('Edit')}
              </Button>
            </div>
            {status !== 'configured' && (
              <p className='text-destructive'>{statuses[status]}</p>
            )}
            {rows.map((tier) => (
              <div
                key={tier.id}
                className='bg-muted/50 space-y-1 rounded-md p-2'
              >
                <p className='font-medium'>
                  {tier.label && `${tier.label} · `}
                  {tier.unit === 'request'
                    ? t('Per request')
                    : 'USD / 1M tokens'}
                  {tier.free && status === 'configured' && (
                    <span className='ml-2'>{t('Explicit zero price')}</span>
                  )}
                </p>
                <div className='grid gap-x-3 gap-y-1 sm:grid-cols-2'>
                  {tier.amounts.map(({ field, price, sale }) => (
                    <span key={field}>
                      {fields.get(field) ?? field} · {price} →{' '}
                      {Number(sale.toPrecision(12))}
                    </span>
                  ))}
                  {tier.missing.map((field) => (
                    <span className='text-destructive' key={field}>
                      {fields.get(field)} · {t('No price set')}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {expression && (
              <details>
                <summary className='cursor-pointer'>
                  {t('Billing expression')}
                </summary>
                <code>{expression}</code>
              </details>
            )}
          </section>
        )
      })}
      {limit < candidates.length && (
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => setLimit(limit + pageSize)}
        >
          {t('Show more')}
        </Button>
      )}
    </>
  )
}

function AuditRows({ items, search }: { items: AuditBatch[]; search: string }) {
  const { t, i18n } = useTranslation()
  const sources = new Map([
    ['manual', t('Manual change')],
    ['api', t('API')],
    ['upstream_sync', t('Upstream price sync')],
  ])
  const rows = items.filter(({ batch, id, actor }) =>
    [id, actor, ...batch.models, ...batch.groups].some((value) =>
      value.toLowerCase().includes(search)
    )
  )
  if (!rows.length) return <p>{t('No results found.')}</p>
  return (
    <>
      {rows.map(({ id, actor, actor_id, at, batch }) => (
        <details key={id} className='border-b py-3'>
          <summary className='cursor-pointer font-medium'>
            {new Date(at * 1000).toLocaleString(toIntlLocale(i18n.language))} ·
            #{actor_id} {actor} · {sources.get(batch.source) ?? t('Unknown')} ·{' '}
            {batch.changes.length}
          </summary>
          <p className='text-muted-foreground mt-2'>
            {t('Batch ID')} {id}
          </p>
          <p>
            {t('Model')} · {batch.models.join(', ') || '—'}
          </p>
          <p>
            {t('Group')} · {batch.groups.join(', ') || '—'}
          </p>
          {batch.changes.map((item) => (
            <div
              key={JSON.stringify([item.name, item.field])}
              className='bg-muted/50 mt-2 space-y-1 rounded-md p-2'
            >
              <b>
                {item.name} · {item.field}
              </b>
              <p>
                {item.previous == null ? '—' : JSON.stringify(item.previous)} →{' '}
                {item.current == null ? '—' : JSON.stringify(item.current)}
              </p>
            </div>
          ))}
        </details>
      ))}
    </>
  )
}

function PricingReviewContent({ onEdit }: Edit) {
  const { t } = useTranslation()
  const [history, setHistory] = useState(false)
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const keyword = search.trim().toLowerCase()
  const integrity = useQuery({
    queryKey: ['model-pricing-config', 'integrity'],
    enabled: !history,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const { data } = await api.get('/api/option/model_pricing/integrity', {
        signal,
        disableDuplicate: true,
      })
      return requireServerSuccess(data).data as PricingReview
    },
  })
  const invalidInterval = !!from && !!to && from > to
  const audit = useQuery({
    queryKey: ['model-pricing-config', 'audit', from, to],
    enabled: history && !invalidInterval,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const items: AuditBatch[] = []
      let offset = 0
      for (;;) {
        const { data } = await api.get('/api/option/model_pricing/audit', {
          params: {
            offset,
            start: from ? Date.parse(`${from}T00:00:00`) / 1000 : undefined,
            end: to ? Date.parse(`${to}T23:59:59`) / 1000 : undefined,
          },
          signal,
          disableDuplicate: true,
        })
        const page = requireServerSuccess(data).data as {
          items: AuditBatch[]
          next: number
          has_more: boolean
        }
        items.push(...page.items)
        if (!page.has_more) return items
        if (page.next <= offset) throw new Error('Invalid audit cursor')
        offset = page.next
      }
    },
  })
  const current = history ? audit : integrity
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('Pricing review')}</DialogTitle>
        <DialogDescription>
          {history
            ? t('Expand a batch to see the saved changes.')
            : t(
                'Saved base price → group price, before personal discounts and request rules.'
              )}
        </DialogDescription>
      </DialogHeader>
      <div className='flex flex-wrap gap-2'>
        <Button
          type='button'
          size='sm'
          aria-pressed={!history}
          variant={history ? 'outline' : 'default'}
          onClick={() => setHistory(false)}
        >
          {t('Price integrity')}
        </Button>
        <Button
          type='button'
          size='sm'
          aria-pressed={history}
          variant={history ? 'default' : 'outline'}
          onClick={() => setHistory(true)}
        >
          {t('Price history')}
        </Button>
        <Input
          className='h-8 min-w-32 flex-1'
          aria-label={t('Search')}
          placeholder={t('Model or group')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {history && (
          <div className='grid w-full min-w-0 grid-cols-2 gap-2'>
            <Input
              type='date'
              className='h-8 min-w-0'
              aria-label={t('Start date')}
              value={from}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Input
              type='date'
              className='h-8 min-w-0'
              aria-label={t('End date')}
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        )}
      </div>
      <div className='min-h-0 overflow-y-auto overscroll-contain text-xs leading-5 [overflow-wrap:anywhere]'>
        {history && invalidInterval && (
          <p role='alert'>{t('Invalid date range')}</p>
        )}
        {current.isLoading && <p role='status'>{t('Loading…')}</p>}
        {current.isError && <p role='alert'>{current.error.message}</p>}
        {!history && integrity.data && (
          <IntegrityRows
            review={integrity.data}
            search={keyword}
            onEdit={onEdit}
          />
        )}
        {history && !invalidInterval && audit.data && (
          <AuditRows items={audit.data} search={keyword} />
        )}
      </div>
    </>
  )
}

export function PricingReviewDialog({ onEdit }: Edit) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type='button'
        variant='outline'
        size='sm'
        onClick={() => setOpen(true)}
      >
        {t('Pricing review')}
      </Button>
      <DialogContent className='grid max-h-[85dvh] min-w-0 grid-rows-[auto_auto_minmax(0,1fr)] sm:max-w-3xl'>
        <PricingReviewContent
          onEdit={(name) => {
            setOpen(false)
            onEdit(name)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
