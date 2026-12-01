import { useQuery } from '@tanstack/react-query'
/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { getUserLogs } from '@/features/usage-logs/api'
import { usageLogSchema } from '@/features/usage-logs/data/schema'
import { toIntlLocale } from '@/i18n/languages'
import { formatBillingCurrencyFromQuota } from '@/lib/currency'
import { formatTimestampToDate } from '@/lib/format'

export function QuotaHistory() {
  const { t, i18n } = useTranslation()
  const [page, setPage] = useState(1)
  const [type, setType] = useState(2)
  const query = useQuery({
    queryKey: ['wallet', 'quota-history', page, type],
    queryFn: async () => {
      const response = await getUserLogs({ p: page, page_size: 10, type })
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Failed to load billing history')
      }
      return {
        ...response.data,
        items: usageLogSchema.array().parse(response.data.items),
      }
    },
  })
  return (
    <div>
      <label className='flex items-center gap-3 text-sm'>
        {t('Type')}
        <select
          className='border-input bg-background h-9 rounded-sm border px-3'
          value={type}
          onChange={(event) => {
            setType(Number(event.target.value))
            setPage(1)
          }}
        >
          <option value={2}>{t('Consumption')}</option>
          <option value={1}>{t('Topup')}</option>
          <option value={6}>{t('Refund')}</option>
        </select>
      </label>
      {query.isPending && (
        <p className='text-muted-foreground py-10 text-center'>
          {t('Loading...')}
        </p>
      )}
      {query.isError && (
        <div className='py-8 text-center'>
          <p>{t('Failed to load billing history')}</p>
          <Button variant='outline' onClick={() => void query.refetch()}>
            {t('Retry')}
          </Button>
        </div>
      )}
      {query.data?.items.length === 0 && (
        <p className='text-muted-foreground py-10 text-center'>
          {t('No billing records found')}
        </p>
      )}
      {query.data?.items.map((record) => (
        <article key={record.id} className='wallet-order-row wallet-quota-row'>
          <div className='wallet-order-main'>
            <strong>{record.model_name || t('Topup Amount')}</strong>
            <div className='wallet-order-meta'>
              {formatTimestampToDate(record.created_at)}
              {record.request_id && (
                <span className='wallet-order-number'>{record.request_id}</span>
              )}
            </div>
          </div>
          <div className='wallet-quota-amount'>
            <strong>
              {record.type === 2 ? '−' : '+'}
              {Math.abs(record.quota).toLocaleString(
                toIntlLocale(i18n.language)
              )}{' '}
              {t('Credits')}
            </strong>
            <small>
              {t('Approx.')}{' '}
              {formatBillingCurrencyFromQuota(Math.abs(record.quota), {
                abbreviate: false,
                digitsSmall: 6,
              })}
            </small>
          </div>
        </article>
      ))}
      {query.data && query.data.total > 0 && (
        <div className='mt-4 flex items-center justify-between gap-3 text-sm'>
          <span>
            {t('Total')}: {query.data.total}
          </span>
          <div className='flex items-center gap-3'>
            <Button
              variant='outline'
              disabled={page === 1 || query.isFetching}
              onClick={() => setPage(page - 1)}
            >
              {t('Previous')}
            </Button>
            <span>
              {page} / {Math.max(1, Math.ceil(query.data.total / 10))}
            </span>
            <Button
              variant='outline'
              disabled={page * 10 >= query.data.total || query.isFetching}
              onClick={() => setPage(page + 1)}
            >
              {t('Next')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
