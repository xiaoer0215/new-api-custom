import { Activity, ArrowUpRight, Plus, WalletCards } from 'lucide-react'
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
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { formatBillingCurrencyFromQuota } from '@/lib/currency'
import { formatCredits } from '@/lib/format'

import type { UserWalletData } from '../types'
import { WalletUsageTrend } from './wallet-usage-trend'

interface WalletStatsCardProps {
  user: UserWalletData | null
  loading?: boolean
  onRecharge?: () => void
  onHistory?: () => void
}

export function WalletStatsCard(props: WalletStatsCardProps) {
  const { t } = useTranslation()
  const quota = props.user?.quota ?? 0
  return (
    <section
      className='wallet-overview grid min-w-0 grid-cols-1 rounded-xl border border-[var(--wallet-border)] bg-[var(--wallet-surface)] shadow-sm @min-[640px]/wallet:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)]'
      aria-label={t('Wallet overview')}
    >
      <div className='wallet-balance-panel relative flex min-w-0 flex-col gap-3 rounded-t-xl border-b border-[var(--wallet-border)] p-4 @min-[640px]/wallet:gap-4 @min-[640px]/wallet:rounded-l-xl @min-[640px]/wallet:rounded-tr-none @min-[640px]/wallet:border-r @min-[640px]/wallet:border-b-0 @min-[640px]/wallet:p-7'>
        <div className='relative flex flex-wrap items-center justify-between gap-3'>
          <span className='flex items-center gap-2 text-sm font-medium text-[var(--wallet-muted)]'>
            <WalletCards
              className='size-4 text-[var(--wallet-accent-text)]'
              aria-hidden='true'
            />
            {t('Current Balance')}
          </span>
          <span className='rounded border border-[var(--wallet-divider)] bg-[var(--wallet-surface)] px-2 py-1 text-xs font-medium text-[var(--wallet-accent-text)]'>
            {t('Active')}
          </span>
        </div>
        <div className='relative min-w-0'>
          {props.loading ? (
            <Skeleton className='my-3 h-10 w-48' />
          ) : (
            <strong className='wallet-balance-value flex flex-wrap items-baseline gap-x-2 text-4xl leading-tight font-semibold tracking-tight text-[var(--wallet-ink)] tabular-nums sm:text-5xl'>
              {formatCredits(quota)}{' '}
              <small className='text-sm font-medium tracking-normal text-[var(--wallet-muted)]'>
                Credits
              </small>
            </strong>
          )}
          {props.loading ? (
            <Skeleton className='h-4 w-40' />
          ) : (
            <p className='mt-2 text-xs leading-relaxed text-[var(--wallet-muted)] sm:text-sm'>
              {t('≈ {{amount}} · Current balance', {
                amount: formatBillingCurrencyFromQuota(quota, {
                  digitsLarge: 2,
                  digitsSmall: 2,
                  abbreviate: false,
                }),
              })}
            </p>
          )}
        </div>
        <div className='relative mt-auto flex flex-wrap gap-2 pt-1'>
          <button
            className='wallet-overview-primary inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition-colors'
            type='button'
            onClick={props.onRecharge}
          >
            <Plus className='size-4' aria-hidden='true' />
            {t('Add Funds')}
          </button>
          <button
            className='inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-[var(--wallet-border)] bg-[var(--wallet-surface)] px-3 text-sm font-medium text-[var(--wallet-ink)] transition-colors hover:bg-[var(--wallet-neutral)]'
            type='button'
            onClick={props.onHistory}
          >
            {t('View details')}{' '}
            <ArrowUpRight className='size-4' aria-hidden='true' />
          </button>
        </div>
      </div>
      <div className='wallet-activity-panel relative grid min-w-0 grid-cols-2 gap-x-5 gap-y-3 rounded-b-xl p-4 @min-[640px]/wallet:gap-y-4 @min-[640px]/wallet:rounded-r-xl @min-[640px]/wallet:rounded-bl-none @min-[640px]/wallet:px-7 @min-[640px]/wallet:py-6'>
        <div className='min-w-0 border-r border-[var(--wallet-border)] pr-3'>
          <span className='text-xs font-medium text-[var(--wallet-muted)] sm:text-sm'>
            {t('Total Usage')}
          </span>
          {props.loading ? (
            <Skeleton className='mt-2 h-7 w-28' />
          ) : (
            <strong className='mt-1 flex flex-wrap items-baseline gap-x-1.5 text-xl font-semibold tracking-tight text-[var(--wallet-ink)] tabular-nums sm:text-2xl'>
              {formatCredits(props.user?.used_quota ?? 0)}{' '}
              <small className='text-xs font-normal tracking-normal text-[var(--wallet-muted)]'>
                Credits
              </small>
            </strong>
          )}
        </div>
        <div className='min-w-0'>
          <span className='flex items-center gap-2 text-xs font-medium text-[var(--wallet-muted)] sm:text-sm'>
            <Activity className='size-3.5' aria-hidden='true' />
            {t('API Requests')}
          </span>
          {props.loading ? (
            <Skeleton className='mt-2 h-7 w-28' />
          ) : (
            <strong className='mt-1 block text-xl font-semibold tracking-tight text-[var(--wallet-ink)] tabular-nums sm:text-2xl'>
              {(props.user?.request_count ?? 0).toLocaleString()}
            </strong>
          )}
        </div>
        <div className='col-span-2 min-w-0 border-t border-[var(--wallet-border)] pt-3'>
          <WalletUsageTrend />
        </div>
      </div>
    </section>
  )
}
