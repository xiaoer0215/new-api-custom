import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
import { useState } from 'react'
import { expect, it, vi } from 'vitest'

import * as walletApi from '../../api'
import type { TopupInfo } from '../../types'
import { RechargeFormCard } from '../recharge-form-card'

function RechargeFixture(props: {
  disabled?: boolean
  topupInfo?: Partial<TopupInfo>
  onPayment: () => void
  onRedeem?: () => void
}) {
  const [amount, setAmount] = useState(50)
  const [preset, setPreset] = useState<number | null>(50)
  const [code, setCode] = useState('')
  return (
    <RechargeFormCard
      topupInfo={{
        enable_online_topup: !props.disabled,
        enable_redemption: !props.disabled,
        pay_methods: [{ name: 'Alipay', type: 'alipay', min_topup: 10 }],
        min_topup: 10,
        stripe_min_topup: 10,
        amount_options: [50, 100],
        discount: {},
        ...props.topupInfo,
      }}
      presetAmounts={[{ value: 50 }, { value: 100 }]}
      selectedPreset={preset}
      onSelectPreset={(value) => {
        setPreset(value.value)
        setAmount(value.value)
      }}
      topupAmount={amount}
      onTopupAmountChange={setAmount}
      paymentAmount={amount}
      processingFee={0}
      paymentMethodType='alipay'
      calculating={false}
      onPaymentMethodSelect={props.onPayment}
      paymentLoading={null}
      redemptionCode={code}
      onRedemptionCodeChange={setCode}
      onRedeem={props.onRedeem ?? (() => undefined)}
      redeeming={false}
    />
  )
}

it('keeps the selected amount when switching between recharge and redemption', async () => {
  render(<RechargeFixture onPayment={vi.fn()} />)
  const user = userEvent.setup()
  expect(screen.queryByText('Amount to pay:')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /^\D*100(?:\.00)? / }))
  expect(
    screen.getByRole('button', { name: /^\D*100(?:\.00)? / })
  ).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('tab', { name: 'Redemption Code' }))
  expect(
    screen.getByRole('heading', { name: 'Review code benefits' })
  ).toBeVisible()
  expect(
    screen.getByPlaceholderText('Enter your redemption code')
  ).toBeVisible()
  expect(
    screen.queryByRole('button', { name: 'Alipay' })
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: 'Topup Amount' }))
  expect(
    screen.getByRole('button', { name: /^\D*100(?:\.00)? / })
  ).toHaveAttribute('aria-pressed', 'true')
})

it('does not advertise a zero fee on payment cards', () => {
  render(<RechargeFixture onPayment={vi.fn()} />)
  expect(screen.getByRole('button', { name: 'Alipay' })).toBeVisible()
  expect(screen.queryByText('Fee-free')).not.toBeInTheDocument()
})

it('previews short codes before redemption and requires a new preview after editing', async () => {
  const preview = vi.spyOn(walletApi, 'previewTopupCode').mockResolvedValue({
    success: true,
    data: {
      eligible: true,
      quota: 5_000_000,
      campaign: '新人福利',
      starts_at: 0,
      expires_at: 0,
    },
  })
  const redeem = vi.fn()
  render(<RechargeFixture onPayment={vi.fn()} onRedeem={redeem} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('tab', { name: 'Redemption Code' }))
  await user.type(screen.getByLabelText('Redemption Code'), '1')
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(preview).toHaveBeenCalledWith('1')
  expect(await screen.findByText('5M Credits')).toBeVisible()
  expect(screen.getByText('New user benefit')).toBeVisible()
  expect(redeem).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Redeem' }))
  expect(redeem).toHaveBeenCalledOnce()
  await user.type(screen.getByLabelText('Redemption Code'), '2')
  expect(
    screen.queryByRole('button', { name: 'Redeem' })
  ).not.toBeInTheDocument()
})

it('shows the server rejection and never offers redemption for a missing code', async () => {
  vi.spyOn(walletApi, 'previewTopupCode').mockResolvedValue({
    success: false,
    message: 'invalid redemption code',
  })
  const redeem = vi.fn()
  render(<RechargeFixture onPayment={vi.fn()} onRedeem={redeem} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('tab', { name: 'Redemption Code' }))
  await user.type(screen.getByLabelText('Redemption Code'), 'missing-code')
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'invalid redemption code'
  )
  expect(
    screen.queryByRole('button', { name: 'Redeem' })
  ).not.toBeInTheDocument()
  expect(redeem).not.toHaveBeenCalled()
})

it('explains that a used code has already been redeemed and disables confirmation', async () => {
  vi.spyOn(walletApi, 'previewTopupCode').mockResolvedValue({
    success: true,
    data: {
      eligible: false,
      reason: 'This code has already been used.',
      quota: 500000,
      expires_at: 0,
      starts_at: 0,
      campaign: '',
    },
  })
  const redeem = vi.fn()
  render(<RechargeFixture onPayment={vi.fn()} onRedeem={redeem} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('tab', { name: 'Redemption Code' }))
  await user.type(screen.getByLabelText('Redemption Code'), 'used-code')
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(
    await screen.findByText('This code has already been used.')
  ).toBeVisible()
  expect(screen.getByRole('button', { name: 'Redeem' })).toBeDisabled()
  expect(redeem).not.toHaveBeenCalled()
})

it('prevents payment below the configured minimum and retains payment selection above it', async () => {
  const onPayment = vi.fn()
  render(<RechargeFixture onPayment={onPayment} />)
  const user = userEvent.setup()
  const input = screen.getByLabelText('Custom Amount')
  await user.clear(input)
  await user.type(input, '1')
  expect(screen.getByRole('button', { name: /Alipay/ })).toBeDisabled()
  await user.clear(input)
  await user.type(input, '50')
  await user.click(screen.getByRole('button', { name: /Alipay/ }))
  expect(onPayment).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'alipay' })
  )
})

it('keeps each gateway minimum when the server waives a method minimum', async () => {
  const onPayment = vi.fn()
  render(
    <RechargeFixture
      onPayment={onPayment}
      topupInfo={{
        min_topup: 100,
        enable_stripe_topup: true,
        stripe_min_topup: 50,
        pay_methods: [
          { name: 'Alipay', type: 'alipay' },
          { name: 'Stripe', type: 'stripe' },
        ],
      }}
    />
  )
  const user = userEvent.setup()
  const input = screen.getByLabelText('Custom Amount')
  expect(input).toHaveAttribute('min', '50')
  expect(screen.getByRole('button', { name: /Alipay/ })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: /Stripe/ }))
  expect(onPayment).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'stripe' })
  )
  await user.clear(input)
  await user.type(input, '49')
  expect(screen.getByRole('button', { name: /Stripe/ })).toBeDisabled()
})

it('honors a method minimum returned for a regular account', () => {
  render(
    <RechargeFixture
      onPayment={vi.fn()}
      topupInfo={{
        pay_methods: [{ name: 'Alipay', type: 'alipay', min_topup: 75 }],
      }}
    />
  )
  expect(screen.getByRole('button', { name: /Alipay/ })).toBeDisabled()
})

it('honors disabled online recharge and redemption settings in both panels', async () => {
  render(<RechargeFixture disabled onPayment={vi.fn()} />)
  expect(
    screen.getByText(
      'Online topup is not enabled. Please use redemption code or contact administrator.'
    )
  ).toBeVisible()
  await userEvent
    .setup()
    .click(screen.getByRole('tab', { name: 'Redemption Code' }))
  expect(
    screen.queryByRole('button', { name: 'Redeem' })
  ).not.toBeInTheDocument()
  expect(
    screen.getByText(
      'Redemption codes are disabled until the administrator confirms compliance terms.'
    )
  ).toBeVisible()
})
