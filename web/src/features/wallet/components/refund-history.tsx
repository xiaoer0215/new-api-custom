import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { formatLocalCurrencyAmount } from '@/lib/currency'
import { formatCredits } from '@/lib/format'

import { getRefundHistory } from '../api'
import { formatTimestamp } from '../lib/billing'

export function RefundHistory(props: { tradeNo: string; enabled: boolean }) {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: ['wallet', 'refunds', props.tradeNo],
    queryFn: () => getRefundHistory(props.tradeNo),
    enabled: props.enabled,
  })
  if (query.isPending) {
    return (
      <p className='text-muted-foreground p-4 text-sm'>{t('Loading...')}</p>
    )
  }
  if (query.isError) {
    return (
      <p role='alert' className='text-destructive p-4 text-sm'>
        {t('Could not load refund history. Try reopening this order.')}
      </p>
    )
  }
  if (!query.data?.length) return null
  return (
    <section className='wallet-refund-history'>
      <h3>{t('Refund history')}</h3>
      {query.data.map((refund) => (
        <article key={refund.id}>
          <div>
            <strong>
              {formatLocalCurrencyAmount(refund.amount_cents / 100, {
                abbreviate: false,
              })}
            </strong>
            <time>{formatTimestamp(refund.created_at)}</time>
          </div>
          <p>
            {t('{{credits}} Credits removed', {
              credits: formatCredits(refund.quota),
            })}
          </p>
          <p>{refund.reason}</p>
        </article>
      ))}
    </section>
  )
}
