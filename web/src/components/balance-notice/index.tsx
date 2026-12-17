import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowUpRight, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { getUserProfile } from '@/features/profile/api'
import { getSelfSubscriptionFull } from '@/features/subscriptions/api'
import { useAuthStore } from '@/stores/auth-store'

import { getBalanceNotice } from './balance-state'

export function BalanceNotice() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const { data, isError } = useQuery({
    queryKey: ['balance-notice', user?.id, user?.quota],
    enabled: Boolean(user?.id),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async () => {
      const [profile, account] = await Promise.all([
        getUserProfile(),
        getSelfSubscriptionFull(),
      ])
      if (
        !profile.success ||
        !profile.data ||
        profile.data.id !== user?.id ||
        !account.success ||
        !account.data ||
        !Array.isArray(account.data.subscriptions)
      ) {
        return null
      }
      return { profile: profile.data, account: account.data }
    },
  })
  if (!user || !data || isError) return null
  const notice = getBalanceNotice(data.profile, data.account)
  if (!notice) return null
  const severity =
    notice === 'subscription' || data.profile.quota <= 0 ? 'danger' : 'warning'
  return (
    <div className='balance-notice' data-severity={severity} role='status'>
      <Wallet aria-hidden='true' />
      <div className='balance-notice-copy'>
        <span>
          {notice === 'subscription'
            ? t(
                'Your subscription has no available Credits. Review your plans or billing preference.'
              )
            : t(
                'Your wallet Credits are running low. Add funds to keep your requests going.'
              )}
        </span>
        <Link
          to='/wallet'
          hash={notice === 'subscription' ? 'subscription' : 'recharge'}
        >
          {notice === 'subscription' ? t('Manage plans') : t('Top up')}
          <ArrowUpRight className='size-3' aria-hidden='true' />
        </Link>
      </div>
    </div>
  )
}
