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
import { ArrowRight, Check, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import '@/styles/wallet-subscriptions.css'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import {
  getPublicPlans,
  getSelfSubscriptionFull,
  updateBillingPreference,
} from '@/features/subscriptions/api'
import { SubscriptionPurchaseDialog } from '@/features/subscriptions/components/dialogs/subscription-purchase-dialog'
import { formatDuration, formatResetPeriod } from '@/features/subscriptions/lib'
import type {
  PlanRecord,
  SelfSubscriptionData,
  UserSubscriptionRecord,
} from '@/features/subscriptions/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatCredits } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { TopupInfo } from '../types'

interface SubscriptionPlansCardProps {
  topupInfo: TopupInfo | null
  onAvailabilityChange?: (available: boolean) => void
  userQuota?: number
  onPurchaseSuccess?: () => void | Promise<void>
}

export function SubscriptionPlansCard(props: SubscriptionPlansCardProps) {
  const { t, i18n } = useTranslation()
  const [plans, setPlans] = useState<PlanRecord[]>([])
  const [account, setAccount] = useState<SelfSubscriptionData | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [cycle, setCycle] = useState('month')
  const [selectedPlan, setSelectedPlan] = useState<PlanRecord | null>(null)
  const [purchaseOpen, setPurchaseOpen] = useState(false)
  const [checkingPurchase, setCheckingPurchase] = useState(false)
  const [purchaseWarning, setPurchaseWarning] = useState<
    UserSubscriptionRecord[] | null
  >(null)
  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      const [catalog, self] = await Promise.all([
        getPublicPlans().then(requireServerSuccess),
        getSelfSubscriptionFull().then(requireServerSuccess),
      ])
      if (!self.data) throw new Error('Missing subscription account data')
      setPlans(catalog.data || [])
      setAccount(self.data)
    } catch (error) {
      setFailed(true)
      handleServerError(error)
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const excluded = new Set(
    plans
      .filter(
        ({ plan }) =>
          plan.show_in_member_upgrade &&
          ['svip', 'pro'].includes(
            (plan.upgrade_group || '').trim().toLowerCase()
          )
      )
      .map(({ plan }) => plan.id)
  )
  const available = plans.filter(
    ({ plan }) => plan.enabled && !excluded.has(plan.id)
  )
  // The self endpoint can still return purchases of plans removed from the public catalog.
  const records = [
    ...new Map(
      [
        ...(account?.all_subscriptions || []),
        ...(account?.subscriptions || []),
      ].map((record) => [record.subscription.id, record])
    ).values(),
  ].filter((record) => !excluded.has(record.subscription.plan_id))
  const now = Date.now() / 1000
  const active = records.filter(
    ({ subscription }) =>
      subscription.status === 'active' && subscription.end_time > now
  )
  const cycles = [...new Set(available.map(({ plan }) => plan.duration_unit))]
  const selectedCycle = cycles.includes(
    cycle as PlanRecord['plan']['duration_unit']
  )
    ? cycle
    : cycles[0]
  const visiblePlans = available.filter(
    ({ plan }) => plan.duration_unit === selectedCycle
  )
  const availableForUser = available.length > 0 || active.length > 0
  const onAvailabilityChange = props.onAvailabilityChange
  useEffect(() => {
    if (!loading) onAvailabilityChange?.(failed || availableForUser)
  }, [onAvailabilityChange, loading, failed, availableForUser])
  const preferences = [
    { value: 'subscription_first', label: t('Subscription First') },
    { value: 'wallet_first', label: t('Wallet First') },
    { value: 'subscription_only', label: t('Subscription Only') },
    { value: 'wallet_only', label: t('Wallet Only') },
  ]
  const changePreference = async (preference: string) => {
    if (saving || !account) return
    setSaving(true)
    try {
      const response = requireServerSuccess(
        await updateBillingPreference(preference)
      )
      setAccount(
        (previous) =>
          previous && {
            ...previous,
            billing_preference: response.data?.billing_preference || preference,
          }
      )
      toast.success(t('Updated successfully'))
    } catch (error) {
      handleServerError(error, t('Update failed'))
    } finally {
      setSaving(false)
    }
  }
  const date = (seconds: number) =>
    new Date(seconds * 1000).toLocaleDateString(toIntlLocale(i18n.language))
  const price = (plan: PlanRecord['plan']) =>
    new Intl.NumberFormat(toIntlLocale(i18n.language), {
      style: 'currency',
      currency: /^[A-Z]{3}$/.test(plan.currency) ? plan.currency : 'USD',
    }).format(plan.price_amount)
  const openPurchase = async (record: PlanRecord) => {
    if (checkingPurchase) return
    setCheckingPurchase(true)
    try {
      const response = requireServerSuccess(await getSelfSubscriptionFull())
      if (!response.data) throw new Error('Missing subscription account data')
      setAccount(response.data)
      const currentTime = Date.now() / 1000
      const freshRecords = [
        ...new Map(
          [
            ...(response.data.all_subscriptions || []),
            ...(response.data.subscriptions || []),
          ].map((item) => [item.subscription.id, item])
        ).values(),
      ]
      const limit = record.plan.max_purchase_per_user
      if (
        limit > 0 &&
        freshRecords.filter(
          (item) => item.subscription.plan_id === record.plan.id
        ).length >= limit
      ) {
        toast.error(t('Limit Reached'))
        return
      }
      const overlapping = freshRecords.filter(({ subscription }) => {
        if (
          subscription.status !== 'active' ||
          subscription.end_time <= currentTime ||
          subscription.start_time > currentTime ||
          excluded.has(subscription.plan_id)
        ) {
          return false
        }
        const existingPlan = plans.find(
          (item) => item.plan.id === subscription.plan_id
        )?.plan
        const hasCredits =
          subscription.amount_total <= 0 ||
          subscription.amount_used < subscription.amount_total
        const resetPeriod = existingPlan?.quota_reset_period
        const frequentReset =
          resetPeriod === 'daily' ||
          resetPeriod === 'weekly' ||
          (resetPeriod === 'custom' &&
            Number(existingPlan?.quota_reset_custom_seconds) > 0 &&
            Number(existingPlan?.quota_reset_custom_seconds) < 30 * 86400)
        const nextReset = Number(subscription.next_reset_time || 0)
        const upcomingReset =
          nextReset > currentTime &&
          nextReset < subscription.end_time &&
          nextReset <= currentTime + 30 * 86400
        return hasCredits || frequentReset || upcomingReset
      })
      setSelectedPlan(record)
      if (overlapping.length) setPurchaseWarning(overlapping)
      else setPurchaseOpen(true)
    } catch (error) {
      handleServerError(error)
    } finally {
      setCheckingPurchase(false)
    }
  }
  if (loading && !account) {
    return (
      <section
        className='wallet-subscriptions'
        aria-busy='true'
        aria-label={t('Subscription Plans')}
      >
        <Skeleton className='h-12 w-64' />
        <Skeleton className='h-60 w-full' />
        <div className='wallet-sub-plans'>
          {[1, 2, 3].map((key) => (
            <Skeleton key={key} className='h-72 w-full' />
          ))}
        </div>
      </section>
    )
  }
  if (failed) {
    return (
      <section className='wallet-subscriptions wallet-sub-empty' role='alert'>
        <h2>{t('Subscription Plans')}</h2>
        <p>{t('Request failed')}</p>
        <button
          type='button'
          className='wallet-sub-button'
          onClick={() => void load()}
          disabled={loading}
        >
          {t('Refresh')}
        </button>
      </section>
    )
  }
  if (!availableForUser) return null
  return (
    <section className='wallet-subscriptions'>
      <header className='wallet-sub-heading'>
        <div>
          <p className='wallet-sub-eyebrow'>{t('Subscription')}</p>
          <h2>
            {available.length > 0
              ? t('Make room for what comes next.')
              : t('My Subscriptions')}
          </h2>
          {available.length > 0 && (
            <p>{t('Find a plan that fits the way you create.')}</p>
          )}
        </div>
        <div className='wallet-sub-heading-actions'>
          <div className='wallet-sub-preference'>
            <div>
              <label htmlFor='wallet-billing-preference'>
                {t('Billing preference')}
              </label>
              <p>{t('Choose which Credits to use first.')}</p>
            </div>
            <select
              id='wallet-billing-preference'
              value={account?.billing_preference || 'wallet_first'}
              disabled={saving}
              onChange={(event) => void changePreference(event.target.value)}
            >
              {preferences.map((pref) => (
                <option
                  key={pref.value}
                  value={pref.value}
                  disabled={
                    active.length === 0 &&
                    pref.value.startsWith('subscription_')
                  }
                >
                  {pref.label}
                </option>
              ))}
            </select>
            <button
              className='wallet-sub-refresh'
              type='button'
              aria-label={t('Refresh')}
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw
                size={18}
                className={loading ? 'animate-spin' : undefined}
              />
            </button>
          </div>
          <a
            className='wallet-sub-help-link'
            href='#subscription'
            onClick={(event) => {
              event.preventDefault()
              document
                .getElementById('wallet-subscription-faq')
                ?.scrollIntoView({ behavior: 'smooth' })
            }}
          >
            {t('How subscriptions work')} <ArrowRight size={16} />
          </a>
        </div>
      </header>
      <section
        aria-label={t('My Subscriptions')}
        className='wallet-sub-current-list'
        data-multiple={active.length > 1}
      >
        {active.length === 0 && (
          <div className='wallet-sub-empty'>
            <h3>{t('My Subscriptions')}</h3>
            <p>{t('No Active')}</p>
          </div>
        )}
        {active.map(({ subscription }) => {
          const plan = plans.find(
            (item) => item.plan.id === subscription.plan_id
          )?.plan
          const total = Math.max(0, subscription.amount_total)
          const used = Math.max(0, subscription.amount_used)
          const remaining = Math.max(0, total - used)
          const percent =
            total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0
          return (
            <article key={subscription.id} className='wallet-sub-current'>
              <div className='wallet-sub-overview'>
                <div className='wallet-sub-overline'>
                  <span>
                    {t('My Subscriptions')} · #{subscription.id}
                  </span>
                  <span className='wallet-sub-status'>{t('Active')}</span>
                </div>
                <h3>
                  {plan?.title || t('Subscription') + ' #' + subscription.id}
                </h3>
                {plan && <p>{plan.subtitle || formatDuration(plan, t)}</p>}
                <div className='wallet-sub-current-bottom'>
                  {plan && (
                    <strong>
                      {price(plan)}
                      <small> / {formatDuration(plan, t)}</small>
                    </strong>
                  )}
                  <span>
                    {t('Until')} {date(subscription.end_time)}
                  </span>
                </div>
              </div>
              <div className='wallet-sub-usage'>
                <div className='wallet-sub-overline'>
                  <h4>{t('Used')}</h4>
                  <span>
                    {date(subscription.start_time)} —{' '}
                    {date(subscription.end_time)}
                  </span>
                </div>
                <div className='wallet-sub-usage-value'>
                  <strong>{formatCredits(used)}</strong>
                  <span>
                    {' '}
                    / {total > 0 ? formatCredits(total) : t('Unlimited')}{' '}
                    {t('Credits')}
                  </span>
                </div>
                {total > 0 && (
                  <progress value={percent} max={100} aria-label={t('Used')} />
                )}
                <div className='wallet-sub-usage-caption'>
                  <span>
                    {t('Used')} {percent}%
                  </span>
                  <strong>
                    {t('Remaining')}{' '}
                    {total > 0 ? formatCredits(remaining) : t('Unlimited')}
                  </strong>
                </div>
                {Boolean(subscription.next_reset_time) && (
                  <div className='wallet-sub-reset'>
                    <RefreshCw size={16} />
                    <span>
                      {t('Next reset')}:{' '}
                      {date(subscription.next_reset_time ?? 0)}
                    </span>
                  </div>
                )}
                {plan && (
                  <p className='wallet-sub-reset'>
                    {formatResetPeriod(plan, t)}
                  </p>
                )}
              </div>
            </article>
          )
        })}
      </section>
      {active.length === 0 &&
        account?.billing_preference === 'subscription_only' && (
          <p role='status'>
            {t(
              'Preference saved as {{pref}}, but no active subscription. Requests will be rejected.',
              { pref: t('Subscription Only') }
            )}
          </p>
        )}
      {available.length > 0 && (
        <section aria-label={t('Subscription Plans')}>
          <header className='wallet-sub-plans-heading'>
            <div>
              <h3>{t('A plan for your next step.')}</h3>
              <p>{t('From a first idea to everyday use.')}</p>
            </div>
            {cycles.length > 1 && (
              <div
                className='wallet-sub-cycle'
                role='group'
                aria-label={t('Validity Period')}
              >
                {cycles.map((unit) => {
                  const sample = available.find(
                    (item) => item.plan.duration_unit === unit
                  )?.plan
                  if (!sample) return null
                  let label = formatDuration(sample, t)
                  if (unit === 'month') label = t('Monthly')
                  if (unit === 'year') label = t('Yearly')
                  return (
                    <button
                      type='button'
                      key={unit}
                      aria-pressed={selectedCycle === unit}
                      onClick={() => setCycle(unit)}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            )}
          </header>
          <div className='wallet-sub-plans'>
            {visiblePlans.map((record, index) => {
              const plan = record.plan
              const purchases = records.filter(
                (item) => item.subscription.plan_id === plan.id
              ).length
              const reached =
                plan.max_purchase_per_user > 0 &&
                purchases >= plan.max_purchase_per_user
              const current = active.some(
                (item) => item.subscription.plan_id === plan.id
              )
              return (
                <article
                  className='wallet-sub-plan'
                  data-current={current}
                  key={plan.id}
                >
                  <div className='wallet-sub-overline'>
                    <span className='wallet-sub-symbol'>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    {current && (
                      <span className='wallet-sub-status'>{t('Active')}</span>
                    )}
                  </div>
                  <h4>{plan.title}</h4>
                  <p className='wallet-sub-description'>
                    {plan.subtitle || formatDuration(plan, t)}
                  </p>
                  <div className='wallet-sub-price'>
                    <strong>{price(plan)}</strong>
                    <span> / {formatDuration(plan, t)}</span>
                  </div>
                  <div className='wallet-sub-credits'>
                    <strong>
                      {plan.total_amount > 0
                        ? formatCredits(plan.total_amount)
                        : t('Unlimited')}
                    </strong>
                    <span>{t('Credits')}</span>
                  </div>
                  <ul>
                    <li>
                      <Check size={16} />
                      {t('Validity Period')}: {formatDuration(plan, t)}
                    </li>
                    <li>
                      <Check size={16} />
                      {t('Quota Reset')}: {formatResetPeriod(plan, t)}
                    </li>
                    {plan.max_purchase_per_user > 0 && (
                      <li>
                        <Check size={16} />
                        {t('Purchase Limit')}: {plan.max_purchase_per_user}
                      </li>
                    )}
                    {plan.upgrade_group && (
                      <li>
                        <Check size={16} />
                        {t('Upgrade Group')}: {plan.upgrade_group}
                      </li>
                    )}
                  </ul>
                  <button
                    className='wallet-sub-button'
                    type='button'
                    disabled={reached || checkingPurchase}
                    onClick={() => void openPurchase(record)}
                  >
                    {reached ? t('Limit Reached') : t('Subscribe Now')}
                    <ArrowRight size={16} />
                  </button>
                </article>
              )
            })}
          </div>
          <p className='wallet-sub-unit-note'>
            {t(
              '1M = 1,000,000 Credits. Credits are billing units, not model tokens.'
            )}
          </p>
        </section>
      )}
      {records.some(
        (item) =>
          !active.some(
            (current) => current.subscription.id === item.subscription.id
          )
      ) && (
        <details className='wallet-sub-history'>
          <summary>{t('Order History')}</summary>
          {records
            .filter(
              (item) =>
                !active.some(
                  (current) => current.subscription.id === item.subscription.id
                )
            )
            .map(({ subscription }) => (
              <div key={subscription.id}>
                <span>
                  {plans.find((item) => item.plan.id === subscription.plan_id)
                    ?.plan.title || t('Subscription')}{' '}
                  #{subscription.id}
                </span>
                <span>
                  {subscription.status === 'cancelled'
                    ? t('Cancelled')
                    : t('Expired')}{' '}
                  · {date(subscription.end_time)}
                </span>
              </div>
            ))}
        </details>
      )}
      <section id='wallet-subscription-faq' className='wallet-sub-faq'>
        <div>
          <p className='wallet-sub-eyebrow'>{t('How subscriptions work')}</p>
          <h3>{t('Good to know before you subscribe.')}</h3>
        </div>
        <div>
          <details>
            <summary>
              {t('How do subscriptions differ from wallet Credits?')}
            </summary>
            <p>
              {t(
                'Subscriptions provide Credits for a set period. Wallet Credits are charged as you use them. Choose your billing preference above.'
              )}
            </p>
          </details>
          <details>
            <summary>{t('Do unused Credits carry over?')}</summary>
            <p>
              {t(
                'Each plan has its own reset schedule. When a reset is scheduled, unused Credits do not carry over. Check the plan details before buying.'
              )}
            </p>
          </details>
          <details>
            <summary>
              {t('What happens when subscription Credits run out?')}
            </summary>
            <p>
              {t(
                'Wallet fallback depends on your billing preference and the plan settings. Subscription-only requests need available subscription Credits.'
              )}
            </p>
          </details>
        </div>
      </section>
      <AlertDialog
        open={purchaseWarning !== null}
        onOpenChange={(open) => {
          if (!open) setPurchaseWarning(null)
        }}
      >
        <AlertDialogContent className='wallet-dialog wallet-sub-repeat-dialog'>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Start a separate subscription?')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'You already have an active plan with Credits remaining or scheduled resets. A new purchase starts a separate subscription. It does not renew your current plan or extend its expiry date.'
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div
            className='wallet-sub-repeat-list'
            role='region'
            aria-label={t('My Subscriptions')}
            tabIndex={0}
          >
            {purchaseWarning?.map(({ subscription }) => (
              <div key={subscription.id}>
                <strong>
                  {plans.find((item) => item.plan.id === subscription.plan_id)
                    ?.plan.title || t('Subscription')}{' '}
                  · #{subscription.id}
                </strong>
                <span>
                  {t('Remaining')}{' '}
                  {subscription.amount_total > 0
                    ? formatCredits(
                        Math.max(
                          0,
                          subscription.amount_total - subscription.amount_used
                        )
                      )
                    : t('Unlimited')}{' '}
                  {t('Credits')} · {t('Until')} {date(subscription.end_time)}
                </span>
              </div>
            ))}
          </div>
          <p className='wallet-sub-repeat-note'>
            {t(
              'Each subscription keeps its own Credits, reset schedule and expiry date. Continue if you want your subscriptions to run at the same time.'
            )}
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setPurchaseWarning(null)
                setPurchaseOpen(true)
              }}
            >
              {t('Continue')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {selectedPlan && (
        <SubscriptionPurchaseDialog
          open={purchaseOpen}
          onOpenChange={(open) => {
            setPurchaseOpen(open)
            if (!open) void load()
          }}
          plan={selectedPlan}
          enableStripe={!!props.topupInfo?.enable_stripe_topup}
          enableCreem={!!props.topupInfo?.enable_creem_topup}
          enableWaffoPancake={!!props.topupInfo?.enable_waffo_pancake_topup}
          enableOnlineTopUp={!!props.topupInfo?.enable_online_topup}
          epayMethods={(props.topupInfo?.pay_methods || []).filter(
            (method) =>
              method.type && !['stripe', 'creem'].includes(method.type)
          )}
          userQuota={props.userQuota}
          onPurchaseSuccess={props.onPurchaseSuccess}
          purchaseLimit={selectedPlan.plan.max_purchase_per_user}
          purchaseCount={
            records.filter(
              (item) => item.subscription.plan_id === selectedPlan.plan.id
            ).length
          }
          walletTheme
        />
      )}
    </section>
  )
}
