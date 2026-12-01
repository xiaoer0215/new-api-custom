import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { QuotaHistory } from '../quota-history'
import { WalletUsageTrend } from '../wallet-usage-trend'

it('includes today and yesterday in separate daily positions and fills days without usage', async () => {
  const now = new Date()
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  yesterday.setHours(12, 0, 0, 0)
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: [
        { created_at: Math.floor(now.getTime() / 1000), quota: 2_000_000 },
        {
          created_at: Math.floor(yesterday.getTime() / 1000),
          quota: 1_000_000,
        },
      ],
    },
  })
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={query}>
      <WalletUsageTrend />
    </QueryClientProvider>
  )
  expect(await screen.findByText('3M Credits')).toBeVisible()
  const chart = document.querySelector('[data-slot="chart"]')
  expect(chart).toBeInTheDocument()
  expect(chart).toBeVisible()
  expect(
    screen.getByRole('list', { name: 'Last 7 days usage' })
  ).toHaveTextContent('Today: 2M Credits')
})

it('loads ten own quota records per page and resets pagination when changing record type', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        total: 11,
        items: [
          {
            id: 1,
            user_id: 42,
            created_at: 1700000000,
            type: 2,
            content: '',
            model_name: 'example-model',
            quota: 500000,
          },
        ],
      },
    },
  })
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={query}>
      <QuotaHistory />
    </QueryClientProvider>
  )
  expect(await screen.findByText('example-model')).toBeVisible()
  expect(screen.getByText('−500,000 Credits')).toBeVisible()
  expect(screen.getByText('Approx. $1')).toBeVisible()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Next' }))
  await screen.findByText('2 / 2')
  expect(get).toHaveBeenCalledWith(
    expect.stringMatching(/\/api\/log\/self\?.*p=2.*page_size=10/)
  )
  await userEvent
    .setup()
    .selectOptions(screen.getByRole('combobox', { name: 'Type' }), '1')
  await screen.findByText('1 / 2')
  expect(get).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/api\/log\/self\?.*p=1.*type=1/)
  )
})

it('offers a retry instead of displaying an empty ledger when the quota API fails', async () => {
  vi.spyOn(api, 'get')
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce({
      data: { success: true, data: { total: 0, items: [] } },
    })
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={query}>
      <QuotaHistory />
    </QueryClientProvider>
  )
  expect(
    await screen.findByText('Failed to load billing history')
  ).toBeVisible()
  expect(screen.queryByText('No billing records found')).not.toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('No billing records found')).toBeVisible()
})

it('does not fabricate a usage curve when the statistics API is unavailable', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: false } })
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={query}>
      <WalletUsageTrend />
    </QueryClientProvider>
  )
  expect(await screen.findByText('Unavailable')).toBeVisible()
  expect(
    screen.queryByRole('img', { name: 'Last 7 days usage' })
  ).not.toBeInTheDocument()
})
