import { parseUserSettings } from '@/features/profile/lib/format'
import { getQuotaWarningThreshold } from '@/features/profile/lib/user-settings'
import type { UserProfile } from '@/features/profile/types'
import type { SelfSubscriptionData } from '@/features/subscriptions/types'

export function getBalanceNotice(
  profile: Pick<UserProfile, 'quota' | 'setting'>,
  account: SelfSubscriptionData,
  now = Date.now() / 1000
): 'wallet' | 'subscription' | null {
  if (!Number.isFinite(profile.quota)) return null
  const settings = parseUserSettings(profile.setting)
  const hasAllowance = account.subscriptions.some(
    ({ subscription: s }) =>
      s.status === 'active' &&
      s.start_time <= now &&
      s.end_time > now &&
      (s.amount_total === 0 || s.amount_total > s.amount_used)
  )
  if (account.billing_preference === 'subscription_only') {
    return hasAllowance ? null : 'subscription'
  }
  if (account.billing_preference !== 'wallet_only' && hasAllowance) return null
  const threshold = getQuotaWarningThreshold(settings?.quota_warning_threshold)
  if (profile.quota <= 0) return 'wallet'
  if (settings?.quota_warning_enabled === false) return null
  return threshold > 0 && profile.quota < threshold ? 'wallet' : null
}
