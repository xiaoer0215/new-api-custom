/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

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
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { UsageLogsProvider } from '../usage-logs-provider'
import { UsageLogsTable } from '../usage-logs-table'

function LogsPage() {
  return (
    <UsageLogsProvider>
      <UsageLogsTable logCategory='common' />
    </UsageLogsProvider>
  )
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  useAuthStore.getState().auth.reset()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  vi.restoreAllMocks()
})

it('applies the selected page size to the usage-log request', async () => {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'admin', role: ROLE.ADMIN })
  const requests: string[] = []
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    requests.push(url)
    let data: unknown = { quota: 0, rpm: 0, tpm: 0 }
    if (url === '/api/subscription/admin/plans') data = []
    else if (url === '/api/group/') data = []
    else if (url.startsWith('/api/log?')) {
      data = { items: [], total: 250 }
    }
    return { data: { success: true, data } }
  })

  const root = createRootRoute()
  const authenticated = createRoute({
    getParentRoute: () => root,
    id: '_authenticated',
  })
  const logs = createRoute({
    getParentRoute: () => authenticated,
    path: '/usage-logs/$section',
    component: LogsPage,
    validateSearch: (search: Record<string, unknown>) => search,
  })
  const router = createRouter({
    routeTree: root.addChildren([authenticated.addChildren([logs])]),
    history: createMemoryHistory({
      initialEntries: ['/usage-logs/common?page=2&pageSize=20'],
    }),
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )

  await waitFor(() =>
    expect(requests.some((url) => url.startsWith('/api/log?'))).toBe(true)
  )
  const user = userEvent.setup()
  const pageSizeSelect = screen
    .getAllByRole('combobox')
    .find((element) => element.textContent?.trim() === '20')
  expect(pageSizeSelect).toBeDefined()
  if (!pageSizeSelect) throw new Error('Rows per page selector was not found')
  await user.click(pageSizeSelect)
  await user.click(await screen.findByRole('option', { name: '50' }))

  await waitFor(() => {
    expect(router.state.location.search).toMatchObject({ pageSize: 50 })
    expect(router.state.location.search).not.toHaveProperty('page')
    const requestUrl = [...requests]
      .reverse()
      .find((url) => url.startsWith('/api/log?'))
    expect(requestUrl).toBeDefined()
    const params = new URLSearchParams(requestUrl?.split('?')[1])
    expect(params.get('p')).toBe('1')
    expect(params.get('page_size')).toBe('50')
  })
})
