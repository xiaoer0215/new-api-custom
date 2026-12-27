import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { useCostMarginLedger } from '../use-cost-margin-ledger'

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(),
  },
}))

afterEach(() => {
  vi.restoreAllMocks()
})

function createWrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

function response(id: number, hasMore: boolean, nextId?: number) {
  return {
    data: {
      success: true,
      data: {
        items: [
          {
            id,
            created_at: 10,
            user_id: 3,
            channel_id: 2,
            channel_name: 'Channel',
            model: 'api',
            group: 'default',
            price: 1,
            cost: 0.4,
            source: 'bill',
            commission: 0.1,
            portions: [],
          },
        ],
        earliest: 1,
        has_more: hasMore,
        next_id: nextId,
      },
    },
  }
}

it('shows received rows while later ledger pages are still loading', async () => {
  let finishSecondPage!: (value: ReturnType<typeof response>) => void
  vi.mocked(api.get)
    .mockResolvedValueOnce(response(21, true, 20))
    .mockImplementationOnce(
      () => new Promise((resolve) => (finishSecondPage = resolve))
    )
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const { result, unmount } = renderHook(() => useCostMarginLedger(1, 100), {
    wrapper: createWrapper(client),
  })
  try {
    await waitFor(() => expect(result.current.data?.items).toHaveLength(1))
    expect(result.current.data).toMatchObject({
      pagesLoaded: 1,
      hasMore: true,
    })
    expect(result.current.isStale).toBe(true)
    expect(result.current.isFetching).toBe(true)
    finishSecondPage(response(19, false))
    await waitFor(() =>
      expect(result.current.data).toMatchObject({
        pagesLoaded: 2,
        hasMore: false,
        items: [{ id: 21 }, { id: 19 }],
      })
    )
    expect(result.current.isStale).toBe(false)
    expect(result.current.isFetching).toBe(false)
  } finally {
    unmount()
    client.clear()
  }
})

it('keeps received ledger rows visible when a later page fails', async () => {
  vi.mocked(api.get)
    .mockResolvedValueOnce(response(21, true, 20))
    .mockRejectedValueOnce(new Error('Slow ledger page'))
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const { result, unmount } = renderHook(() => useCostMarginLedger(1, 100), {
    wrapper: createWrapper(client),
  })
  try {
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.data).toMatchObject({
      pagesLoaded: 1,
      hasMore: true,
      items: [{ id: 21 }],
    })
  } finally {
    unmount()
    client.clear()
  }
})
