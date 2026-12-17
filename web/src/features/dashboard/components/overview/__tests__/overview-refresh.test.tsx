import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import {
  useOverviewAccount,
  useOverviewUsage,
} from '@/features/dashboard/hooks/use-overview-data'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

let client: QueryClient

function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

beforeEach(() => {
  vi.useFakeTimers()
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  useAuthStore.getState().auth.setUser({ id: 1, username: 'first', role: 1 })
})

afterEach(() => {
  cleanup()
  client.clear()
  useAuthStore.getState().auth.reset()
  vi.useRealTimers()
})

test('a poll across midnight fetches new usage and advances the calendar range', async () => {
  const before = new Date(2026, 10, 20, 23, 59, 58)
  vi.setSystemTime(before)
  vi.spyOn(api, 'get').mockImplementation(async (_url, config) => ({
    data: {
      success: true,
      data: [
        {
          created_at: (config?.params as { end_timestamp: number })
            .end_timestamp,
          count: 1,
        },
      ],
    },
  }))
  const { result } = renderHook(() => useOverviewUsage(1, 7), { wrapper })
  await act(() => vi.advanceTimersByTimeAsync(2))
  expect(result.current.data?.start).toBe(
    new Date(2026, 10, 14).getTime() / 1000
  )
  expect(result.current.data?.end).toBe(before.getTime() / 1000)
  await act(() => vi.advanceTimersByTimeAsync(30_002))
  expect(result.current.data?.start).toBe(
    new Date(2026, 10, 15).getTime() / 1000
  )
  expect(result.current.data?.rows[0].created_at).toBeGreaterThan(
    before.getTime() / 1000
  )
})

test('balance and lifetime counters refresh and a new account never inherits them', async () => {
  const first = {
    id: 1,
    username: 'first',
    role: 1,
    quota: 80,
    used_quota: 20,
    request_count: 4,
  }
  vi.spyOn(api, 'get').mockImplementation(async () => ({
    data: { success: true, data: { ...first } },
  }))
  const { result } = renderHook(() => useOverviewAccount(), { wrapper })
  await act(() => vi.advanceTimersByTimeAsync(2))
  expect(result.current).toMatchObject({
    id: 1,
    quota: 80,
    used_quota: 20,
    request_count: 4,
  })
  Object.assign(first, { quota: 65, used_quota: 35, request_count: 5 })
  await act(() => vi.advanceTimersByTimeAsync(30_002))
  expect(result.current).toMatchObject({
    id: 1,
    quota: 65,
    used_quota: 35,
    request_count: 5,
  })
  act(() =>
    useAuthStore
      .getState()
      .auth.setUser({ id: 2, username: 'second', role: 1, quota: 9 })
  )
  await act(() => vi.advanceTimersByTimeAsync(2))
  expect(result.current).toMatchObject({ id: 2, quota: 9 })
})
