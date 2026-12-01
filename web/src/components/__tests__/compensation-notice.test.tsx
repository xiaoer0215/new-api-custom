import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { CompensationNotice } from '../compensation-notice'

const clients: QueryClient[] = []
const auth = useAuthStore.getState()
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear())
  useAuthStore.setState(auth, true)
})

it('shows active group and balance benefits with expandable details, excluding expired groups', async () => {
  useAuthStore
    .getState()
    .auth.setUser({ id: 19, username: 'beneficiary', role: 1 })
  const future = Math.floor(Date.now() / 1000) + 3600
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        groups: [
          {
            id: 1,
            target_group: 'bundle',
            system_group: 'default',
            reason: 'Service interruption',
            token_id: 0,
            ratio: 0.01,
            expires_at: future,
            rpm: 12,
            concurrency: 2,
          },
          {
            id: 2,
            target_group: 'expired',
            system_group: 'default',
            reason: '',
            token_id: 0,
            ratio: 0.02,
            expires_at: 1,
            rpm: 0,
            concurrency: 0,
          },
        ],
        receipts: [{ id: 1, quota: 1000000, created_at: future - 3600 }],
      },
    },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  clients.push(client)
  render(
    <QueryClientProvider client={client}>
      <CompensationNotice />
    </QueryClientProvider>
  )
  const summary = await screen.findByText('Your compensation benefits')
  fireEvent.click(summary)
  expect(screen.getByText(/bundle · 0.01×/)).toBeVisible()
  expect(screen.getByText(/Service interruption/)).toBeVisible()
  expect(screen.queryByText(/Uses channels in default/)).not.toBeInTheDocument()
  expect(screen.getByText(/Compensation added: 1M Credits/)).toBeVisible()
  expect(screen.queryByText(/expired/)).not.toBeInTheDocument()
})

it('does not show a notice when the account has no compensation', async () => {
  useAuthStore
    .getState()
    .auth.setUser({ id: 20, username: 'unaffected', role: 1 })
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { groups: [], receipts: [] } },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  clients.push(client)
  render(
    <QueryClientProvider client={client}>
      <CompensationNotice />
    </QueryClientProvider>
  )
  await waitFor(() =>
    expect(client.getQueryState(['compensation-benefits', 20])?.status).toBe(
      'success'
    )
  )
  expect(
    screen.queryByText('Your compensation benefits')
  ).not.toBeInTheDocument()
})

it('removes the last timed benefit on expiry while the page stays open', async () => {
  vi.useFakeTimers()
  const client = new QueryClient()
  clients.push(client)
  try {
    vi.setSystemTime(new Date('2026-11-18T12:00:00Z'))
    useAuthStore.getState().auth.setUser({ id: 21, username: 'test', role: 1 })
    client.setQueryData(['compensation-benefits', 21], {
      groups: [
        { id: 1, target_group: 'bundle', expires_at: Date.now() / 1000 + 2 },
      ],
      receipts: [],
    })
    render(
      <QueryClientProvider client={client}>
        <CompensationNotice />
      </QueryClientProvider>
    )
    expect(screen.getByText('Your compensation benefits')).toBeVisible()
    await act(async () => vi.advanceTimersByTimeAsync(2001))
    expect(screen.queryByText('Your compensation benefits')).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})
