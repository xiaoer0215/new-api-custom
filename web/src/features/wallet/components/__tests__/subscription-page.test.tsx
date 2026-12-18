import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render as renderUI, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import * as subscriptionApi from '@/features/subscriptions/api'
import type {
  PlanRecord,
  SelfSubscriptionData,
} from '@/features/subscriptions/types'

import { SubscriptionPlansCard } from '../subscription-plans-card'

function render(element: React.ReactElement) {
  return renderUI(
    <QueryClientProvider client={new QueryClient()}>
      {element}
    </QueryClientProvider>
  )
}

const monthly: PlanRecord = {
  plan: {
    id: 1,
    title: 'Studio',
    price_amount: 49,
    currency: 'USD',
    duration_unit: 'month',
    duration_value: 1,
    quota_reset_period: 'monthly',
    enabled: true,
    show_in_member_upgrade: false,
    allow_balance_pay: true,
    allow_wallet_overflow: true,
    sort_order: 0,
    max_purchase_per_user: 1,
    total_amount: 30000000,
  },
}
const yearly: PlanRecord = {
  plan: {
    ...monthly.plan,
    id: 2,
    title: 'Studio Annual',
    duration_unit: 'year',
    price_amount: 490,
  },
}
const self: SelfSubscriptionData = {
  billing_preference: 'subscription_first',
  subscriptions: [],
  all_subscriptions: [],
}

beforeEach(() => {
  vi.spyOn(subscriptionApi, 'getPublicPlans').mockResolvedValue({
    success: true,
    data: [monthly, yearly],
  })
  vi.spyOn(subscriptionApi, 'getSelfSubscriptionFull').mockResolvedValue({
    success: true,
    data: self,
  })
})

it('filters actual plan periods without inventing annual prices', async () => {
  render(<SubscriptionPlansCard topupInfo={null} />)
  expect(await screen.findByRole('heading', { name: 'Studio' })).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Yearly' }))
  expect(screen.getByRole('heading', { name: 'Studio Annual' })).toBeVisible()
  expect(
    screen.queryByRole('heading', { name: 'Studio' })
  ).not.toBeInTheDocument()
  expect(screen.getByText('$490.00')).toBeVisible()
  expect(screen.getByText('30M')).toBeVisible()
})

it('keeps purchased subscriptions visible when their plans are no longer sold', async () => {
  vi.mocked(subscriptionApi.getPublicPlans).mockResolvedValue({
    success: true,
    data: [],
  })
  const record = {
    subscription: {
      id: 8,
      user_id: 1,
      plan_id: 99,
      status: 'active',
      start_time: 1700000000,
      end_time: 4102444800,
      amount_total: 30000000,
      amount_used: 18600000,
    },
  }
  vi.mocked(subscriptionApi.getSelfSubscriptionFull).mockResolvedValue({
    success: true,
    data: { ...self, subscriptions: [record], all_subscriptions: [record] },
  })
  render(<SubscriptionPlansCard topupInfo={null} />)
  expect(await screen.findByText('18.6M')).toBeVisible()
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '62')
  expect(
    screen.getByRole('heading', { name: 'My Subscriptions' })
  ).toBeVisible()
  expect(
    screen.queryByText('Find a plan that fits the way you create.')
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('region', { name: 'Subscription Plans' })
  ).not.toBeInTheDocument()
})

it('hides subscription content when no plans or active subscriptions exist', async () => {
  vi.mocked(subscriptionApi.getPublicPlans).mockResolvedValue({
    success: true,
    data: [],
  })
  const availability = vi.fn()
  const page = render(
    <SubscriptionPlansCard
      topupInfo={null}
      onAvailabilityChange={availability}
    />
  )
  await waitFor(() => expect(availability).toHaveBeenLastCalledWith(false))
  expect(page.container).toBeEmptyDOMElement()
  expect(
    screen.queryByRole('button', { name: 'Subscribe Now' })
  ).not.toBeInTheDocument()
})

it.each([
  ['active', 4102444800, true],
  ['active', 1700000000, false],
  ['expired', 1700000000, false],
  ['cancelled', 4102444800, false],
])(
  'with a withdrawn plan and %s subscription ending at %s, visibility is %s',
  async (status, end, visible) => {
    vi.mocked(subscriptionApi.getPublicPlans).mockResolvedValue({
      success: true,
      data: [{ plan: { ...monthly.plan, enabled: false } }],
    })
    vi.mocked(subscriptionApi.getSelfSubscriptionFull).mockResolvedValue({
      success: true,
      data: {
        ...self,
        all_subscriptions: [
          {
            subscription: {
              id: 8,
              user_id: 1,
              plan_id: 1,
              status: String(status),
              start_time: 1600000000,
              end_time: Number(end),
              amount_total: 30000000,
              amount_used: 30000000,
            },
          },
        ],
      },
    })
    const availability = vi.fn()
    render(
      <SubscriptionPlansCard
        topupInfo={null}
        onAvailabilityChange={availability}
      />
    )
    await waitFor(() => expect(availability).toHaveBeenLastCalledWith(visible))
    expect(
      screen.queryByRole('button', { name: 'Subscribe Now' })
    ).not.toBeInTheDocument()
  }
)

it('persists the chosen billing preference through the real API boundary', async () => {
  const update = vi
    .spyOn(subscriptionApi, 'updateBillingPreference')
    .mockResolvedValue({
      success: true,
      data: { billing_preference: 'wallet_only' },
    })
  render(<SubscriptionPlansCard topupInfo={null} />)
  const select = await screen.findByRole('combobox', {
    name: 'Billing preference',
  })
  await userEvent.selectOptions(select, 'wallet_only')
  await waitFor(() => expect(update).toHaveBeenCalledWith('wallet_only'))
  expect(select).toHaveValue('wallet_only')
})

it('offers a retry after loading fails and recovers without a blank page', async () => {
  vi.mocked(subscriptionApi.getPublicPlans).mockRejectedValueOnce(
    new Error('Offline')
  )
  render(<SubscriptionPlansCard topupInfo={null} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Request failed')
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByRole('heading', { name: 'Studio' })).toBeVisible()
})

it('retains the saved preference when the server rejects an update', async () => {
  vi.spyOn(subscriptionApi, 'updateBillingPreference').mockResolvedValue({
    success: false,
    message: 'Rejected',
  })
  render(<SubscriptionPlansCard topupInfo={null} />)
  const select = await screen.findByRole('combobox', {
    name: 'Billing preference',
  })
  await userEvent.selectOptions(select, 'wallet_only')
  await waitFor(() => expect(select).not.toBeDisabled())
  expect(select).toHaveValue('subscription_first')
})

it('blocks repeat purchases when the server purchase limit is reached', async () => {
  const record = {
    subscription: {
      id: 8,
      user_id: 1,
      plan_id: 1,
      status: 'expired',
      start_time: 1600000000,
      end_time: 1700000000,
      amount_total: 30000000,
      amount_used: 30000000,
    },
  }
  vi.mocked(subscriptionApi.getSelfSubscriptionFull).mockResolvedValue({
    success: true,
    data: { ...self, all_subscriptions: [record] },
  })
  render(<SubscriptionPlansCard topupInfo={null} />)
  expect(
    await screen.findByRole('button', { name: 'Limit Reached' })
  ).toBeDisabled()
})
