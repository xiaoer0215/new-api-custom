import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { PerfSummaryAllData } from '@/features/performance-metrics/types'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { PerformanceHealthPanel } from '../performance-health-panel'

let client: QueryClient

afterEach(() => {
  cleanup()
  client.clear()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
})

async function renderPanel(role: number, response: PerfSummaryAllData | Error) {
  useAuthStore.getState().auth.setUser({ id: 5, role, username: 'reader' })
  const request = vi.spyOn(api, 'get')
  if (response instanceof Error) request.mockRejectedValue(response)
  else request.mockResolvedValue({ data: response })
  const router = createRouter({
    routeTree: createRootRoute({ component: PerformanceHealthPanel }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return request
}

it('shows only personal request data and links to public status separately', async () => {
  const request = await renderPanel(1, {
    success: true,
    data: {
      models: [],
      enabled: true,
      window_end: 87000,
      request_success_series: [
        { ts: 86400, success_rate: 75, request_count: 4 },
      ],
    },
  })
  expect(
    await screen.findByRole('button', { name: /75.00% · 4 Requests/ })
  ).toBeVisible()
  expect(
    screen.getByRole('link', { name: 'View service status' })
  ).toHaveAttribute('href', '/status-board')
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    '/api/user/self/performance',
  ])
})

it('shows collection disabled for the platform without drawing empty hours', async () => {
  const request = await renderPanel(ROLE.ADMIN, {
    success: true,
    data: { models: [], enabled: false },
  })
  expect(
    await screen.findByText('Performance collection is disabled')
  ).toBeVisible()
  expect(
    screen.queryByRole('region', { name: 'Hourly request success rate' })
  ).toBeNull()
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    '/api/data/perf-metrics/summary',
  ])
})

it('keeps service navigation available when the request metrics fail', async () => {
  await renderPanel(1, new Error('offline'))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(
    screen.queryByRole('region', { name: 'Hourly request success rate' })
  ).toBeNull()
  expect(
    screen.getByRole('link', { name: 'View service status' })
  ).toHaveAttribute('href', '/status-board')
})
