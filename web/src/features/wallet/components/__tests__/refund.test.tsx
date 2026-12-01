import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { RefundDialog } from '../dialogs/refund-dialog'

it('limits a refund to its order and available balance, then submits the order and idempotency key', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        paid_cents: 30000,
        refunded_cents: 0,
        max_refund_cents: 20000,
        credited_quota: 150000000,
        refunded_quota: 0,
        balance: 100000000,
      },
    },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: { id: 1 } } })
  const success = vi.fn()
  const close = vi.fn()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <RefundDialog tradeNo='ORDER-300' onClose={close} onSuccess={success} />
    </QueryClientProvider>
  )
  const amount = await screen.findByLabelText('Refund amount')
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Reason'), 'Requested by customer')
  await user.type(amount, '200.01')
  expect(screen.getByRole('button', { name: 'Confirm refund' })).toBeDisabled()
  expect(post).not.toHaveBeenCalled()
  await user.clear(amount)
  await user.type(amount, '150')
  expect(
    screen.getByText('75M Credits will be removed from this wallet.')
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Confirm refund' }))
  await waitFor(() => expect(success).toHaveBeenCalledOnce())
  expect(post).toHaveBeenCalledWith(
    '/api/user/topup/refund',
    expect.objectContaining({
      trade_no: 'ORDER-300',
      amount: '150',
      reason: 'Requested by customer',
      request_id: expect.any(String),
    })
  )
  expect(close).toHaveBeenCalledOnce()
})

it('shows a failed quote and prevents submission', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: false, message: 'Only paid orders can be refunded.' },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <RefundDialog tradeNo='UNPAID' onClose={vi.fn()} onSuccess={vi.fn()} />
    </QueryClientProvider>
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Only paid orders can be refunded.'
  )
  expect(screen.getByRole('button', { name: 'Confirm refund' })).toBeDisabled()
})
