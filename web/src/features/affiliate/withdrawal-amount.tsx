import { useTranslation } from 'react-i18next'

import type { AffiliateWithdrawal } from '../wallet/types'
import { formatWithdrawalAmount } from './withdrawal-money'

export function WithdrawalAmount({
  withdrawal,
}: {
  withdrawal: AffiliateWithdrawal
}) {
  const { t } = useTranslation()
  if (withdrawal.status !== 'partial') {
    return <>{formatWithdrawalAmount(withdrawal.amount)}</>
  }

  return (
    <span className='inline-grid gap-0.5 text-xs leading-5 font-normal whitespace-normal tabular-nums'>
      <span className='font-semibold'>
        {t('Paid amount')} {formatWithdrawalAmount(withdrawal.paid_amount)}
      </span>
      <span className='text-muted-foreground'>
        {t('Requested amount')} {formatWithdrawalAmount(withdrawal.amount)}
      </span>
      <span className='text-blue-700 dark:text-blue-300'>
        {t('Returned to referral earnings')}{' '}
        {formatWithdrawalAmount(withdrawal.returned_amount)}
      </span>
    </span>
  )
}
