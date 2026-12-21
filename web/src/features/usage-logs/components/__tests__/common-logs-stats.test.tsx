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
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { CommonLogsStats } from '../common-logs-stats'
import { UsageLogsProvider } from '../usage-logs-provider'

async function renderStats({ count = 23, rpm = 37, tpm = 18452 } = {}) {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/data/self') {
      return {
        data: {
          success: true,
          data: [
            {
              created_at: 1,
              model_name: 'test-model',
              quota: 0,
              count,
              token_used: 0,
            },
          ],
        },
      }
    }
    if (typeof url === 'string' && url.startsWith('/api/log/self/stat?')) {
      return {
        data: {
          success: true,
          data: { quota: 0, rpm, tpm },
        },
      }
    }
    return { data: { success: true, data: [] } }
  })

  const root = createRootRoute()
  const auth = createRoute({ getParentRoute: () => root, id: '_authenticated' })
  const logs = createRoute({
    getParentRoute: () => auth,
    path: '/usage-logs/$section',
    component: CommonLogsStats,
    validateSearch: (search: Record<string, unknown>) => search,
  })
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([logs])]),
    history: createMemoryHistory({ initialEntries: ['/usage-logs/common'] }),
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  render(
    <QueryClientProvider client={client}>
      <UsageLogsProvider>
        <RouterProvider router={router} />
      </UsageLogsProvider>
    </QueryClientProvider>
  )
  await screen.findByText(String(count))
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('keeps request, RPM, and TPM values together under their metric labels', async () => {
  await renderStats()

  const requestLabel = screen
    .getAllByText('Requests')
    .find((element) => element.closest('dl'))
  const metrics = requestLabel?.closest('dl')

  expect(metrics).not.toBeNull()
  expect(within(metrics as HTMLElement).getByText('RPM')).toBeVisible()
  expect(within(metrics as HTMLElement).getByText('TPM')).toBeVisible()
  expect(within(metrics as HTMLElement).getByText('23')).toBeVisible()
  expect(within(metrics as HTMLElement).getByText('37')).toBeVisible()
  expect(within(metrics as HTMLElement).getByText('18,452')).toBeVisible()
  for (const label of ['Requests', 'RPM', 'TPM']) {
    expect(within(metrics as HTMLElement).getByText(label)).toHaveClass(
      'whitespace-nowrap'
    )
    expect(
      within(metrics as HTMLElement).getByText(label).parentElement
    ).toHaveClass('flex', 'items-center')
  }
  expect(metrics?.querySelectorAll('svg')).toHaveLength(3)
})

it('keeps all three labels readable beside a compact TPM value and stacks each pair in a narrow column', async () => {
  await renderStats({ count: 366, rpm: 4, tpm: 456500 })
  const tpm = await screen.findByTitle('456,500')
  expect(tpm).toHaveTextContent('456.5K')
  const metrics = tpm.closest('dl')
  if (!metrics) throw new Error('Missing usage metrics')
  expect(
    within(metrics)
      .getAllByRole('definition')
      .map((el) => el.textContent)
  ).toEqual(['366', '4', '456.5K'])
  const labels = within(metrics).getAllByRole('term')
  expect(labels.map((el) => el.textContent)).toEqual(['Requests', 'RPM', 'TPM'])
  for (const label of labels) {
    expect(label).not.toHaveClass('truncate')
    expect(label.querySelector('.truncate')).toBeNull()
    expect(label.parentElement).toHaveClass(
      'flex-col',
      '@min-[350px]/stats:flex-row'
    )
  }
})
