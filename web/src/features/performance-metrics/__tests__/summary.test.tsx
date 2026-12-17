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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PerformanceOverview } from '@/features/dashboard/components/models/performance-overview'
import { PerformanceHealthPanel } from '@/features/dashboard/components/overview/performance-health-panel'
import { ModelDetailsPerformance } from '@/features/pricing/components/model-details-performance'
import { UptimeSparkline } from '@/features/pricing/components/model-details-uptime-sparkline'
import type { PricingModel } from '@/features/pricing/types'
import { useAuthStore } from '@/stores/auth-store'

const chart = vi.hoisted(() =>
  vi.fn(
    (_props: {
      spec: { data: { id: string; values: Record<string, unknown>[] }[] }
    }) => null
  )
)
vi.mock('@visactor/react-vchart', () => ({ VChart: chart }))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { setCurrentTheme: vi.fn() },
}))

let client: QueryClient
beforeEach(() => {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'admin', role: 10 })
  chart.mockClear()
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
})
afterEach(() => {
  cleanup()
  client.clear()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
})

const summary = { success_rate: 99.01, avg_latency_ms: 1009, avg_tps: 5 }
const windowStart = 1789387200
const windowEnd = windowStart + 23 * 3600 + 1800
const groups = [
  {
    group: 'a',
    success_rate: 100,
    avg_latency_ms: 1000,
    avg_ttft_ms: 100,
    avg_tps: 5,
    series: [
      {
        ts: windowStart,
        avg_ttft_ms: 100,
        avg_latency_ms: 1000,
        success_rate: 100,
        avg_tps: 5,
      },
    ],
  },
  {
    group: 'b',
    success_rate: 0,
    avg_latency_ms: 2000,
    avg_ttft_ms: 0,
    avg_tps: 0,
    series: [
      {
        ts: windowStart,
        avg_ttft_ms: 0,
        avg_latency_ms: 2000,
        success_rate: 0,
        avg_tps: 0,
      },
    ],
  },
]

const model: PricingModel = {
  id: 1,
  model_name: 'test-model',
  quota_type: 0,
  model_ratio: 1,
  completion_ratio: 1,
  enable_groups: ['a', 'b'],
}

function renderModelDetails() {
  client.setQueryData(['perf-metrics', 'test-model'], {
    success: true,
    data: {
      model_name: 'test-model',
      summary,
      series: [
        {
          ts: windowStart,
          avg_ttft_ms: 100,
          avg_latency_ms: 1009,
          success_rate: 99.01,
          avg_tps: 5,
        },
      ],
      window_start: windowStart,
      window_end: windowEnd,
      groups,
    },
  })
  return render(
    <QueryClientProvider client={client}>
      <ModelDetailsPerformance model={model} />
    </QueryClientProvider>
  )
}

async function renderSummary(component: typeof PerformanceHealthPanel) {
  const router = createRouter({
    routeTree: createRootRoute({ component }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('server performance summaries', () => {
  it('leaves missing history and metrics blank without a preview control', () => {
    render(
      <QueryClientProvider client={client}>
        <ModelDetailsPerformance
          model={model}
          variant='compact'
          weeklyEnd={windowEnd}
        />
      </QueryClientProvider>
    )
    const weekly = within(screen.getByRole('img', { name: 'Last 7 days' }))
    expect(weekly.getAllByTitle(/No data$/)).toHaveLength(28)
    expect(screen.getAllByText('—')).toHaveLength(3)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('automatically carries a recorded zero across idle windows while preserving measured group statistics', () => {
    render(
      <QueryClientProvider client={client}>
        <ModelDetailsPerformance
          model={model}
          variant='compact'
          weeklyGroup={groups[1]}
          weeklyEnd={windowEnd}
        />
      </QueryClientProvider>
    )
    expect(screen.getByText('0.00%')).toBeVisible()
    expect(screen.getByText('2.00s')).toBeVisible()
    expect(screen.getByText('—')).toBeVisible()
    const weekly = within(screen.getByRole('img', { name: 'Last 7 days' }))
    expect(weekly.getAllByTitle(/ · 0\.00%$/)).toHaveLength(4)
    expect(weekly.getAllByTitle(/Last recorded rate · 0\.00%$/)).toHaveLength(3)
    expect(weekly.getAllByTitle(/No data$/)).toHaveLength(24)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('offers a retry when loading the weekly history fails without substituting samples', () => {
    const retry = vi.fn()
    render(
      <QueryClientProvider client={client}>
        <ModelDetailsPerformance
          model={model}
          variant='compact'
          weeklyError
          onRetry={retry}
        />
      </QueryClientProvider>
    )
    const error = screen.getByRole('alert')
    expect(error).toHaveTextContent('Failed to load performance metrics')
    expect(screen.queryByRole('img', { name: 'Sample data' })).toBeNull()
    fireEvent.click(within(error).getByRole('button', { name: 'Retry' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it.each([PerformanceHealthPanel, PerformanceOverview])(
    'uses the weighted server result across models',
    async (Component) => {
      client.setQueryData(
        Component === PerformanceHealthPanel
          ? ['dashboard', 'performance', 1, 'platform']
          : ['dashboard-perf-metrics-summary', 24],
        {
          success: true,
          data: {
            summary,
            models: groups.map((group) => ({
              ...group,
              model_name: group.group,
            })),
          },
        }
      )
      await renderSummary(Component)
      expect(screen.getByText('99.01%')).toBeVisible()
      expect(screen.queryByText('50.00%')).not.toBeInTheDocument()
      expect(screen.getByText('1.01s')).toBeVisible()
    }
  )

  it('shows the server summary and series incident count for model details instead of averaging groups', () => {
    renderModelDetails()
    expect(screen.getByText('99.01%')).toBeVisible()
    expect(screen.queryByText('50.00%')).not.toBeInTheDocument()
    expect(screen.getByText('1 incidents in the last 24 hours')).toBeVisible()
  })

  it('feeds the uptime chart from the backend series rather than group averages', async () => {
    renderModelDetails()
    await waitFor(() => expect(chart).toHaveBeenCalled())
    const specs = chart.mock.calls.map(([props]) => props.spec)
    const uptime = specs.find((value) => value.data[0].id === 'uptime')
    const uptimeValues = uptime?.data[0].values.map((value) => value.uptime)
    expect(uptimeValues).toContain(99.01)
    expect(uptimeValues).not.toContain(50)
  })

  it('shows each group success rate in its own sparkline label', () => {
    renderModelDetails()
    expect(screen.getByText('100.00%')).toBeVisible()
    expect(screen.getByText('0.00%')).toBeVisible()
  })

  it('displays the supplied group summary instead of averaging hourly percentages', () => {
    render(
      <UptimeSparkline
        overallSuccessRate={99.01}
        series={[
          {
            date: '2026-09-14T11:00:00Z',
            uptime_pct: 100,
            incidents: 0,
            outage_minutes: 0,
          },
          {
            date: '2026-09-14T12:00:00Z',
            uptime_pct: 0,
            incidents: 1,
            outage_minutes: 0,
          },
        ]}
      />
    )
    expect(screen.getByText('99.01%')).toBeVisible()
    expect(screen.queryByText('50.00%')).not.toBeInTheDocument()
  })

  it('keeps an empty summary unknown instead of inventing a zero success rate', async () => {
    client.setQueryData(['dashboard', 'performance', 1, 'platform'], {
      success: true,
      data: { models: [], summary: null },
    })
    await renderSummary(PerformanceHealthPanel)
    expect(screen.getAllByText('—')).toHaveLength(3)
    expect(screen.queryByText('0.00%')).not.toBeInTheDocument()
  })
})
