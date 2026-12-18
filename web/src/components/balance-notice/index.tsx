import { Link } from '@tanstack/react-router'
import { ArrowUpRight, Wallet } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { useSelfSubscriptions } from '@/features/subscriptions/hooks/use-self-subscriptions'
import { useAuthStore } from '@/stores/auth-store'

import { getBalanceNotice } from './balance-state'
import { useBalanceProfile } from './use-balance-profile'

export function BalanceNotice() {
  const { t } = useTranslation()
  const userId = useAuthStore((s) => s.auth.user?.id)
  const { data: profile } = useBalanceProfile()
  const {
    data: account,
    dataUpdatedAt,
    refetch,
  } = useSelfSubscriptions(Boolean(userId))
  useEffect(() => {
    const { user, setUser } = useAuthStore.getState().auth
    if (!profile || !user || profile.id !== user.id) return
    if (
      profile.quota !== user.quota ||
      profile.used_quota !== user.used_quota ||
      profile.group !== user.group
    ) {
      setUser({
        ...user,
        quota: profile.quota,
        used_quota: profile.used_quota,
        group: profile.group,
      })
    }
  }, [profile])
  useEffect(() => {
    if (!account) return
    const now = Date.now()
    const due = account.subscriptions
      .flatMap(({ subscription: s }) => [
        s.start_time,
        s.end_time,
        s.next_reset_time ?? 0,
      ])
      .map((time) => time * 1000)
      .filter((time) => time > now)
    if (!due.length) return
    const at = Math.min(...due)
    let timer: number
    const wake = () => {
      window.clearTimeout(timer)
      if (document.hidden) return
      const remaining = at - Date.now()
      if (remaining <= 0) {
        document.removeEventListener('visibilitychange', wake)
        void refetch()
        return
      }
      timer = window.setTimeout(wake, Math.min(remaining, 2_147_483_647))
    }
    document.addEventListener('visibilitychange', wake)
    wake()
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [account, dataUpdatedAt, refetch])
  if (!userId || !profile || !account) return null
  const notice = getBalanceNotice(profile, account)
  if (!notice) return null
  const severity =
    notice === 'subscription' || profile.quota <= 0 ? 'danger' : 'warning'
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
