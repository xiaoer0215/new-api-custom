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

import { SubscriberList } from '../subscriber-list'
import { SubscriptionsProvider } from '../subscriptions-provider'

const language = createInstance()
await language.init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: {} } },
})
let client: QueryClient
beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  client.setQueryData(['system-options'], { success: true, data: [] })
})
afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
})

function mountList() {
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={language}>
        <SubscriptionsProvider>
          <SubscriberList />
        </SubscriptionsProvider>
      </I18nextProvider>
    </QueryClientProvider>
  )
}

describe('subscriber list', () => {
  it('shows an empty state and disables paging when no subscriptions exist', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: { items: [], total: 0 } },
    })
    mountList()
    expect(await screen.findByText('No subscriptions found')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Next' }).hasAttribute('disabled')
    ).toBe(true)
  })
  it('shows subscriber identity and plan and sends search and status filters', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          items: [
            {
              id: 9,
              user_id: 7,
              username: 'alice',
              display_name: 'Alice',
              plan_id: 4,
              plan_title: 'Pro',
              effective_status: 'active',
              source: 'admin',
              start_time: 1700000000,
              end_time: 1800000000,
              amount_total: 0,
              amount_used: 0,
            },
          ],
          total: 1,
        },
      },
    })
    mountList()
    expect(await screen.findByText('Alice')).toBeTruthy()
    expect(screen.getByText('Pro')).toBeTruthy()
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Search users or plans' }),
      { target: { value: 'alice' } }
    )
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Subscription status' }),
      { target: { value: 'expired' } }
    )
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith(
        '/api/subscription/admin/subscriptions',
        {
          params: { p: 1, page_size: 20, keyword: 'alice', status: 'expired' },
        }
      )
    )
  })
  it('shows an error and recovers when retry succeeds', async () => {
    vi.spyOn(api, 'get')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({
        data: { success: true, data: { items: [], total: 0 } },
      })
    mountList()
    expect(await screen.findByRole('alert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No subscriptions found')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
