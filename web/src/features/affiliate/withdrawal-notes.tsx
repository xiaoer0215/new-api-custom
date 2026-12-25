import { useTranslation } from 'react-i18next'

import type { AffiliateWithdrawal } from '../wallet/types'

export function WithdrawalNotes({
  withdrawal,
}: {
  withdrawal: AffiliateWithdrawal
}) {
  const { t } = useTranslation()
  const request = withdrawal.note?.trim()
  const review = withdrawal.review_note?.trim()
  const rejected = withdrawal.status === 'rejected'
  if (!request && !review && !rejected) return null

  return (
    <dl className='grid min-w-0 gap-1.5 text-xs leading-5 wrap-anywhere whitespace-pre-wrap'>
      {request && (
        <div>
          <dt className='text-muted-foreground'>{t('Request note')}</dt>
          <dd>{request}</dd>
        </div>
      )}
      {(review || rejected) && (
        <div>
          <dt
            className={
              rejected ? 'text-destructive' : 'text-blue-700 dark:text-blue-300'
            }
          >
            {rejected ? t('Rejection reason') : t('Review note')}
          </dt>
          <dd>{review || t('No rejection reason provided')}</dd>
        </div>
      )}
    </dl>
  )
}
