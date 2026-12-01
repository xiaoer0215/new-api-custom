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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { PaymentWhitelist } from '../payment-whitelist'
import { paymentAmountToCents } from '../payment-whitelist-api'

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

const pending = {
  id: 9,
  user_id: 42,
  payment_method: 'alipay',
  rule_id: 1,
  status: 'pending',
  source: 'automatic',
  qualified_cents: 1050,
  currency: 'CNY',
  mode: 'cumulative',
  threshold_cents: 1000,
  created_at: 1,
  updated_at: 1,
  reviewed_by: 0,
  reason: '',
}

beforeEach(() => {
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.endsWith('/rules')
        ? { rules: [] }
        : { items: [pending], total: 1 },
    },
  }))
  vi.mocked(api.post).mockResolvedValue({ data: { success: true, data: {} } })
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

async function renderWhitelist() {
  const i18n = createInstance()
  await i18n.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { translation: {} } },
    interpolation: { escapeValue: false },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <PaymentWhitelist
          methodOptions={[{ value: 'alipay', label: 'Alipay' }]}
        />
      </I18nextProvider>
    </QueryClientProvider>
  )
  await screen.findByRole('button', { name: 'Approve' })
}

describe('Payment whitelist', () => {
  it('prevents an Enter key in whitelist fields from submitting the enclosing settings form', async () => {
    await renderWhitelist()
    expect(
      fireEvent.keyDown(screen.getByLabelText('Paid amount threshold'), {
        key: 'Enter',
      })
    ).toBe(false)
  })

  it.each([
    ['pending', 'Reject', 'reject'],
    ['approved', 'Revoke', 'revoke'],
  ])(
    'confirms the %s entry action and sends %s as %s',
    async (status, label, action) => {
      await renderWhitelist()
      if (status === 'approved') {
        vi.mocked(api.get).mockImplementation(async (url) => ({
          data: {
            success: true,
            data: url.endsWith('/rules')
              ? { rules: [] }
              : { items: [{ ...pending, status }], total: 1 },
          },
        }))
        fireEvent.change(screen.getByLabelText('Status'), {
          target: { value: status },
        })
      }
      fireEvent.click(await screen.findByRole('button', { name: label }))
      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
      await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith(
          '/api/user/topup/whitelist/entries/9/review',
          { action, reason: '' }
        )
      )
    }
  )

  it('requires a confirmation before approval and locks repeated submissions until completion', async () => {
    let resolve: (value: {
      data: { success: boolean; data: object }
    }) => void = () => {
      throw new Error('Request was not started')
    }
    vi.mocked(api.post).mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    await renderWhitelist()
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(api.post).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Review reason'), {
      target: { value: 'Verified payment' },
    })
    const confirm = screen.getByRole('button', { name: 'Confirm' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    await waitFor(() => expect(confirm).toBeDisabled())
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith(
      '/api/user/topup/whitelist/entries/9/review',
      { action: 'approve', reason: 'Verified payment' }
    )
    resolve({ data: { success: true, data: {} } })
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Confirm' })
      ).not.toBeInTheDocument()
    )
  })

  it('saves an exact two-decimal threshold and rejects extra precision', async () => {
    await renderWhitelist()
    fireEvent.change(screen.getByLabelText('Rule payment method'), {
      target: { value: 'alipay' },
    })
    fireEvent.change(screen.getByLabelText('Paid amount threshold'), {
      target: { value: '10.001' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add rule' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'two decimal places'
    )
    expect(api.post).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Paid amount threshold'), {
      target: { value: '10.29' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add rule' }))
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/user/topup/whitelist/rules', {
        id: undefined,
        payment_method: 'alipay',
        mode: 'cumulative',
        currency: 'USD',
        threshold_cents: 1029,
        enabled: true,
      })
    )
  })

  it('adds one specified user to one channel and keeps a business failure visible', async () => {
    await renderWhitelist()
    vi.mocked(api.post).mockResolvedValue({
      data: { success: false, message: 'User does not exist' },
    })
    fireEvent.change(screen.getByLabelText('User ID'), {
      target: { value: '42' },
    })
    fireEvent.change(screen.getByLabelText('Manual whitelist payment method'), {
      target: { value: 'alipay' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add to whitelist' }))
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/api/user/topup/whitelist/manual',
        { user_id: 42, payment_method: 'alipay', reason: '' }
      )
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'User does not exist'
    )
    expect(screen.getByLabelText('User ID')).toHaveValue('42')
  })

  it('refreshes eligibility explicitly and filters entries by a validated user ID', async () => {
    await renderWhitelist()
    fireEvent.click(
      screen.getByRole('button', { name: 'Refresh eligibility checks' })
    )
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/api/user/topup/whitelist/scan',
        {}
      )
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Filter' })).toBeEnabled()
    )
    fireEvent.change(screen.getByLabelText('Filter by user ID'), {
      target: { value: '42' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(
        '/api/user/topup/whitelist/entries',
        { params: { status: 'pending', user_id: '42', p: 1, page_size: 10 } }
      )
    )
  })
})

describe('Payment threshold decimal conversion', () => {
  it.each([
    ['0.01', 1],
    ['10.29', 1029],
    ['100', 10000],
    ['0', null],
    ['1.001', null],
    ['1e3', null],
    ['-1', null],
    ['90071992547409.92', null],
  ])('converts %s to %s without rounding invalid values', (value, expected) => {
    expect(paymentAmountToCents(value as string)).toBe(expected)
  })
})
