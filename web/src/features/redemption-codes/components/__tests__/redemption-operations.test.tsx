import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { RedemptionOperations } from '../redemption-operations'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('risk events tolerate null associations and allow navigating past twenty records', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (String(url).includes('/audit')) {
      return { data: { success: true, data: { items: [], total: 0 } } }
    }
    const page = new URL(String(url), 'http://localhost').searchParams.get('p')
    return {
      data: {
        success: true,
        data: {
          total: 21,
          items: [
            {
              id: Number(page),
              user_id: 10,
              redemption_id: page === '2' ? 22 : 11,
              created_at: 1700000000,
              reason: 'blocked',
              ip_hash: '',
              browser_hash: '',
              device_hash: '',
              associated_user_ids: null,
              allowed: false,
            },
          ],
        },
      },
    }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <RedemptionOperations view='risk' />
    </QueryClientProvider>
  )
  expect(await screen.findByText(/Code ID 11/)).toBeTruthy()
  expect(screen.getByText(/None found/)).toBeTruthy()
  fireEvent.click(screen.getAllByRole('button', { name: 'Next' })[0])
  expect(await screen.findByText(/Code ID 22/)).toBeTruthy()
  await waitFor(() =>
    expect(get.mock.calls.some(([url]) => String(url).includes('p=2'))).toBe(
      true
    )
  )
  client.clear()
})
