import {
  focusManager,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'

import { createAppQueryClient } from '@/lib/query-client'

const clients: ReturnType<typeof createAppQueryClient>[] = []

afterEach(() => {
  cleanup()
  clients.splice(0).forEach((client) => client.clear())
  focusManager.setFocused(undefined)
})

test('refreshes stale queries when the browser window regains focus', async () => {
  const client = createAppQueryClient()
  clients.push(client)
  const fetchData = vi
    .fn<() => Promise<string>>()
    .mockResolvedValueOnce('before change')
    .mockResolvedValueOnce('after change')
  const wrapper = (props: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
  )
  const { result } = renderHook(
    () =>
      useQuery({
        queryKey: ['focus-refresh-regression'],
        queryFn: fetchData,
        staleTime: 0,
      }),
    { wrapper }
  )

  await waitFor(() => expect(result.current.data).toBe('before change'))
  await act(async () => {
    focusManager.setFocused(false)
    focusManager.setFocused(true)
  })

  await waitFor(() => expect(result.current.data).toBe('after change'))
  expect(fetchData).toHaveBeenCalledTimes(2)
})
