import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { parseBillingAmountToQuota } from '@/lib/currency'

import type { AffiliateWithdrawal } from '../../wallet/types'
import { WithdrawalAmount } from '../withdrawal-amount'
import { WithdrawalNotes } from '../withdrawal-notes'
import { WithdrawalReview } from '../withdrawal-review'

afterEach(() => {
  vi.restoreAllMocks()
})

const withdrawal: AffiliateWithdrawal = {
  id: 12,
  user_id: 22,
  amount: parseBillingAmountToQuota(500),
  status: 'pending',
  account_type: 'balance',
  account_no: 'Friend',
  created_at: 1,
  updated_at: 1,
}

async function openReview(
  row: AffiliateWithdrawal = withdrawal,
  notice?: string
) {
  const user = userEvent.setup()
  const onReviewed = vi.fn()
  const client = new QueryClient({
    defaultOptions: { mutations: { gcTime: 0 } },
  })
  render(
    <QueryClientProvider client={client}>
      <WithdrawalReview
        withdrawal={row}
        notice={notice}
        onClose={vi.fn()}
        onReviewed={onReviewed}
      />
    </QueryClientProvider>
  )
  const status = await screen.findByRole('combobox')
  expect(status).toHaveTextContent('Approved')
  await user.click(status)
  await user.click(await screen.findByRole('option', { name: 'Paid' }))
  const input = await screen.findByLabelText('Paid amount')
  return { user, input, status, onReviewed }
}

it('shows the return before payment and submits only the paid amount in quota units', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const { user, input, onReviewed } = await openReview()
  expect(input).toHaveValue('500')
  await user.clear(input)
  await user.type(input, '400')
  await user.type(screen.getByLabelText('Review note'), '  Paid in part  ')
  expect(screen.getByText('$100')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Submit' }))
  await waitFor(() => expect(onReviewed).toHaveBeenCalledOnce())
  expect(post).toHaveBeenCalledWith(
    '/api/user/admin/affiliate/withdrawals/12/review',
    {
      status: 'partial',
      paid_amount: parseBillingAmountToQuota(400),
      review_note: 'Paid in part',
    }
  )
})

it('keeps the previous approval note separate from the request, instructions and rejection reason', async () => {
  const { user, status } = await openReview(
    {
      ...withdrawal,
      status: 'approved',
      note: '申请原文',
      review_note: '已核对',
    },
    '每周到账'
  )
  expect(screen.getByText('申请原文')).toBeVisible()
  expect(screen.getByText('每周到账')).toBeVisible()
  expect(screen.getByLabelText('Review note')).toHaveValue('已核对')
  await user.click(status)
  await user.click(await screen.findByRole('option', { name: 'Rejected' }))
  const reason = screen.getByLabelText('Rejection reason')
  expect(reason).toHaveValue('')
  expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
  await user.type(reason, '资料不齐')
  await user.click(status)
  await user.click(await screen.findByRole('option', { name: 'Paid' }))
  expect(screen.getByLabelText('Review note')).toHaveValue('已核对')
  await user.clear(screen.getByLabelText('Review note'))
  expect(
    screen.getByText('Leave blank to keep the previous review note.')
  ).toBeVisible()
})

it('shows both sides of the withdrawal without masking the review', () => {
  render(
    <WithdrawalNotes
      withdrawal={{
        ...withdrawal,
        status: 'partial',
        note: '申请原文',
        review_note: '部分到账',
      }}
    />
  )
  expect(screen.getByText('申请原文')).toBeVisible()
  expect(screen.getByText('部分到账')).toBeVisible()
})

it('keeps the exact full withdrawal when the default amount is submitted', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const { user, onReviewed } = await openReview()
  expect(screen.getByText('$0')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Submit' }))
  await waitFor(() => expect(onReviewed).toHaveBeenCalledOnce())
  expect(post).toHaveBeenCalledWith(
    '/api/user/admin/affiliate/withdrawals/12/review',
    { status: 'paid', paid_amount: withdrawal.amount }
  )
})

it('blocks invalid payments and clears the payment payload when switching back to approval', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const { user, input, status } = await openReview()
  const submit = screen.getByRole('button', { name: 'Submit' })
  for (const invalid of [
    '',
    '0',
    '-1',
    '500.01',
    '1e2',
    '0.000000001',
    '499.99999999',
  ]) {
    await user.clear(input)
    if (invalid) await user.type(input, invalid)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(submit).toBeDisabled()
  }
  await user.click(status)
  await user.click(await screen.findByRole('option', { name: 'Approved' }))
  expect(screen.queryByLabelText('Paid amount')).not.toBeInTheDocument()
  await user.click(submit)
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/user/admin/affiliate/withdrawals/12/review',
      { status: 'approved' }
    )
  )
})

it('shows requested, paid and returned amounts for a partial withdrawal', () => {
  render(
    <WithdrawalAmount
      withdrawal={{
        ...withdrawal,
        status: 'partial',
        paid_amount: parseBillingAmountToQuota(400),
        returned_amount: parseBillingAmountToQuota(100),
      }}
    />
  )
  expect(screen.getByText(/Paid amount.*\$400/)).toBeVisible()
  expect(screen.getByText(/Requested amount.*\$500/)).toBeVisible()
  expect(screen.getByText(/Returned to referral earnings.*\$100/)).toBeVisible()
})
