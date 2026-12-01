import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { BillingHistoryDialog } from '../dialogs/billing-history-dialog'

const record = {
  id: 1,
  user_id: 42,
  username: 'alice',
  display_name: 'Alice',
  user_group: 'vip',
  amount: 10,
  money: 3.25,
  trade_no: 'ORDER-001',
  payment_method: 'stripe',
  create_time: 1700000000,
  status: 'success',
}
let pending = false
let redemption = false
let subscription = false

beforeEach(() => {
  pending = false
  redemption = false
  subscription = false
  useAuthStore.getState().auth.setUser({ id: 42, username: 'alice', role: 1 })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (String(url).includes('/topup/refunds')) {
      return { data: { success: true, data: [] } }
    }
    if (String(url).includes('/stats')) {
      return {
        data: {
          success: true,
          data: { today_income: 12.5, yesterday_income: 8, unpaid_count: 7 },
        },
      }
    }
    return {
      data: {
        success: true,
        data: {
          total: 1,
          items: [
            {
              ...record,
              status: pending ? 'pending' : 'success',
              ...(subscription
                ? {
                    record_type: 'subscription',
                    amount: 0,
                    subscription_plan_title: 'Studio',
                  }
                : {}),
              ...(redemption
                ? {
                    record_type: 'redemption',
                    credited_quota: 5000000,
                    redemption_name: 'Welcome',
                    payment_method: 'redemption',
                  }
                : {}),
            },
          ],
        },
      },
    }
  })
  vi.spyOn(api, 'post').mockResolvedValue({ data: { success: true } })
  vi.spyOn(api, 'delete').mockResolvedValue({
    data: { success: true, data: { deleted: 2 } },
  })
})
afterEach(() => {
  useAuthStore.getState().auth.setUser(null)
})

async function renderHistory(admin = false) {
  useAuthStore
    .getState()
    .auth.setUser({ id: 42, username: 'alice', role: admin ? 10 : 1 })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <BillingHistoryDialog embedded open onOpenChange={() => undefined} />
      </QueryClientProvider>
    ),
  })
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  render(<RouterProvider router={router} />)
  await screen.findByText('ORDER-001')
}

it('shows redeemed Credits as a code transaction without payment or refund controls', async () => {
  redemption = true
  await renderHistory(true)
  expect(screen.getByText(/5M Credits/)).toBeVisible()
  await userEvent
    .setup()
    .click(screen.getByRole('button', { name: 'More actions' }))
  expect(
    screen.queryByRole('menuitem', { name: 'Refund' })
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('menuitem', { name: 'Complete Order' })
  ).not.toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Details' }))
  const dialog = screen.getByRole('dialog', { name: 'Billing details' })
  expect(
    dialog.querySelector('.wallet-receipt-top .wallet-receipt-quota')
  ).toHaveTextContent('Credits added')
  expect(within(dialog).queryByText('Payment')).not.toBeInTheDocument()
})

it('shows subscription purchases without claiming wallet credit or offering topup refunds', async () => {
  subscription = true
  await renderHistory(true)
  expect(screen.getByText('Subscription')).toBeVisible()
  await userEvent
    .setup()
    .click(screen.getByRole('button', { name: 'More actions' }))
  expect(
    screen.queryByRole('menuitem', { name: 'Refund' })
  ).not.toBeInTheDocument()
  await userEvent.setup().keyboard('{Escape}')
  await userEvent.setup().click(screen.getByRole('button', { name: 'Details' }))
  const dialog = screen.getByRole('dialog', { name: 'Billing details' })
  expect(within(dialog).getByText('Studio')).toBeVisible()
  expect(
    within(dialog).queryByText('Credits have been added to your wallet.')
  ).not.toBeInTheDocument()
})

it('shows admin income and user identity, and asks for confirmation before cleanup', async () => {
  await renderHistory(true)
  const user = userEvent.setup()
  expect(screen.getByText('Today income')).toBeVisible()
  expect(screen.getByTitle('Click to copy: 42')).toHaveTextContent(
    'User ID: 42'
  )
  expect(screen.getByRole('button', { name: 'User: Alice' })).toBeVisible()
  expect(screen.queryByText('User group: vip')).not.toBeInTheDocument()
  await user.click(
    screen.getByRole('button', {
      name: 'Clear pending orders older than 30 days',
    })
  )
  expect(api.delete).not.toHaveBeenCalled()
  const confirmation = screen.getByRole('alertdialog', {
    name: 'Confirm cleanup of old pending orders',
  })
  await user.click(
    within(confirmation).getByRole('button', { name: 'Confirm' })
  )
  await waitFor(() =>
    expect(api.delete).toHaveBeenCalledWith('/api/user/topup/pending_old')
  )
})

it('hides admin identity and operations in the user list and details and uses only the self endpoint', async () => {
  await renderHistory()
  const user = userEvent.setup()
  expect(screen.queryByText(/User ID/)).not.toBeInTheDocument()
  expect(screen.queryByText('Today income')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Complete Order' })
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Details' }))
  const details = screen.getByRole('dialog', { name: 'Billing details' })
  expect(within(details).getByText('ORDER-001')).toBeVisible()
  expect(within(details).queryByText(/User ID/)).not.toBeInTheDocument()
  expect(api.get).toHaveBeenCalledWith(
    expect.stringContaining('/api/user/topup/self?')
  )
  expect(api.get).not.toHaveBeenCalledWith('/api/user/topup/stats')
})

it('shows identity in administrator details and protects manual completion with confirmation', async () => {
  pending = true
  await renderHistory(true)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Details' }))
  const details = screen.getByRole('dialog', { name: 'Billing details' })
  expect(within(details).getByText('Alice')).toBeVisible()
  expect(within(details).getByText('#42')).toBeVisible()
  expect(within(details).queryByText('vip')).not.toBeInTheDocument()
  expect(
    within(details).getByText('ORDER-001').closest('.wallet-receipt-reference')
  ).toBeInTheDocument()
  expect(
    details.querySelector('.wallet-receipt-top .wallet-receipt-quota')
  ).toBeInTheDocument()
  expect(within(details).getByText('Transaction information')).toBeVisible()
  expect(within(details).getByText('Processing status')).toBeVisible()
  await user.keyboard('{Escape}')
  expect(
    screen.queryByRole('button', { name: 'Complete Order' })
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'More actions' }))
  await user.click(screen.getByRole('menuitem', { name: 'Complete Order' }))
  expect(api.post).not.toHaveBeenCalled()
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Confirm',
    })
  )
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith('/api/user/topup/complete', {
      trade_no: 'ORDER-001',
    })
  )
})

it('keeps the billing page inline and allows keyboard switching to quota history', async () => {
  await renderHistory()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  const user = userEvent.setup()
  const orders = screen.getByRole('tab', { name: 'Order History' })
  orders.focus()
  await user.keyboard('{ArrowRight}')
  await user.keyboard('{Enter}')
  expect(screen.getByRole('tab', { name: 'Quota history' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await waitFor(() =>
    expect(api.get).toHaveBeenCalledWith(
      expect.stringContaining('/api/log/self?')
    )
  )
})
