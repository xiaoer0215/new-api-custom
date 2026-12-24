import { formatBillingCurrencyFromQuota } from '@/lib/currency'

export function formatWithdrawalAmount(quota?: number) {
  return formatBillingCurrencyFromQuota(quota, {
    digitsLarge: 8,
    digitsSmall: 8,
  })
}
