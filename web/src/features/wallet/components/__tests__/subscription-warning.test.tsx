import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render as renderUI, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import * as subscriptionApi from '@/features/subscriptions/api'
import type {
  PlanRecord,
  UserSubscriptionRecord,
} from '@/features/subscriptions/types'

import { SubscriptionPlansCard } from '../subscription-plans-card'

function render(element: React.ReactElement) {
  return renderUI(
    <QueryClientProvider client={new QueryClient()}>
      {element}
    </QueryClientProvider>
  )
}

vi.mock(
  '@/features/subscriptions/components/dialogs/subscription-purchase-dialog',
  () => ({
    SubscriptionPurchaseDialog: (props: { open: boolean }) =>
      props.open ? <div role='dialog' aria-label='Payment options' /> : null,
  })
)
const now = Math.floor(Date.now() / 1000)
const plan: PlanRecord = {
  plan: {
    id: 1,
    title: 'Studio',
    price_amount: 49,
    currency: 'USD',
    duration_unit: 'month',
    duration_value: 1,
    quota_reset_period: 'never',
    enabled: true,
    show_in_member_upgrade: false,
    allow_balance_pay: true,
    allow_wallet_overflow: true,
    sort_order: 0,
    max_purchase_per_user: 0,
    total_amount: 30000000,
  },
}
const record: UserSubscriptionRecord = {
  subscription: {
    id: 8,
    user_id: 1,
    plan_id: 1,
    status: 'active',
    start_time: now - 86400,
    end_time: now + 29 * 86400,
    amount_total: 30000000,
    amount_used: 10000000,
  },
}
beforeEach(() => {
  vi.spyOn(subscriptionApi, 'getPublicPlans').mockResolvedValue({
    success: true,
    data: [plan],
  })
  vi.spyOn(subscriptionApi, 'getSelfSubscriptionFull').mockResolvedValue({
    success: true,
    data: {
      billing_preference: 'subscription_first',
      subscriptions: [record],
      all_subscriptions: [record],
    },
  })
})
it.each([
  ['never', 10000000, 0, true],
  ['never', 30000000, 0, false],
  ['daily', 30000000, 0, true],
  ['weekly', 30000000, 0, true],
  ['monthly', 30000000, 0, false],
  ['custom', 30000000, 86400 * 7, true],
  ['custom', 30000000, 86400 * 30, false],
] as const)(
  'warns for %s reset and %i used Credits only when remaining Credits or recurring resets apply',
  async (reset, used, seconds, warn) => {
    vi.mocked(subscriptionApi.getPublicPlans).mockResolvedValue({
      success: true,
      data: [
        {
          plan: {
            ...plan.plan,
            quota_reset_period: reset,
            quota_reset_custom_seconds: seconds,
          },
        },
      ],
    })
    const item = { subscription: { ...record.subscription, amount_used: used } }
    vi.mocked(subscriptionApi.getSelfSubscriptionFull).mockResolvedValue({
      success: true,
      data: {
        billing_preference: 'subscription_first',
        subscriptions: [item],
        all_subscriptions: [item],
      },
    })
    render(<SubscriptionPlansCard topupInfo={null} />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Subscribe Now' })
    )
    if (warn) {
      expect(await screen.findByRole('alertdialog')).toBeVisible()
      expect(
        screen.queryByRole('dialog', { name: 'Payment options' })
      ).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    }
    expect(
      await screen.findByRole('dialog', { name: 'Payment options' })
    ).toBeVisible()
  }
)
it('refreshes the account before deciding and cancellation never opens payment', async () => {
  render(<SubscriptionPlansCard topupInfo={null} />)
  const button = await screen.findByRole('button', { name: 'Subscribe Now' })
  const count = vi.mocked(subscriptionApi.getSelfSubscriptionFull).mock.calls
    .length
  await userEvent.click(button)
  expect(await screen.findByRole('alertdialog')).toBeVisible()
  expect(subscriptionApi.getSelfSubscriptionFull).toHaveBeenCalledTimes(
    count + 1
  )
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog', { name: 'Payment options' })).toBeNull()
})
it('does not warn for expired subscriptions and does not proceed if the refresh fails', async () => {
  const expired = {
    subscription: { ...record.subscription, end_time: now - 1 },
  }
  vi.mocked(subscriptionApi.getSelfSubscriptionFull).mockResolvedValue({
    success: true,
    data: {
      billing_preference: 'wallet_first',
      subscriptions: [expired],
      all_subscriptions: [expired],
    },
  })
  render(<SubscriptionPlansCard topupInfo={null} />)
  const button = await screen.findByRole('button', { name: 'Subscribe Now' })
  vi.mocked(subscriptionApi.getSelfSubscriptionFull).mockRejectedValueOnce(
    new Error('Offline')
  )
  await userEvent.click(button)
  await waitFor(() => expect(button).not.toBeDisabled())
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(screen.queryByRole('dialog', { name: 'Payment options' })).toBeNull()
  await userEvent.click(button)
  expect(
    await screen.findByRole('dialog', { name: 'Payment options' })
  ).toBeVisible()
})
it('warns for a removed plan with a future reset even when its current Credits are used up', async () => {
  const removed = {
    subscription: {
      ...record.subscription,
      plan_id: 99,
      amount_used: 30000000,
      next_reset_time: now + 86400,
    },
  }
  vi.mocked(subscriptionApi.getSelfSubscriptionFull).mockResolvedValue({
    success: true,
    data: {
      billing_preference: 'subscription_first',
      subscriptions: [removed],
      all_subscriptions: [removed],
    },
  })
  render(<SubscriptionPlansCard topupInfo={null} />)
  await userEvent.click(
    await screen.findByRole('button', { name: 'Subscribe Now' })
  )
  expect(await screen.findByRole('alertdialog')).toBeVisible()
})
