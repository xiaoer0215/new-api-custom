import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'

import { api } from '@/lib/api'
import { STATUS_STORAGE_KEY } from '@/lib/status-query'
import { Route } from '@/routes/_authenticated/dashboard/$section'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { SummaryCards } from '../summary-cards'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  localStorage.removeItem(STATUS_STORAGE_KEY)
  localStorage.removeItem('system-config-storage')
})

function showSummary(
  search = '',
  quota: number | null = 99470000,
  currency: Record<string, string | number> = {},
  recentUsage = 0,
  breakdownAvailable = true
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  onTestFinished(() => client.clear())
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(api, 'get').mockImplementation(async (path) => {
    let data: unknown = []
    if (path === '/api/status') data = { log_max_range_days: 30, ...currency }
    if (path === '/api/data/self/token-breakdown') {
      if (!breakdownAvailable) throw new Error('Usage logs unavailable')
      const now = Math.floor(Date.now() / 1000)
      data = [
        {
          created_at: now - 2 * 86400,
          prompt_tokens: 1000,
          completion_tokens: 200,
        },
        { created_at: now - 60, prompt_tokens: 400, completion_tokens: 80 },
      ]
    }
    if (path === '/api/data/self' && recentUsage) {
      const now = Math.floor(Date.now() / 1000)
      data = [
        { created_at: now - 2 * 86400, quota: 5000000, count: 1 },
        { created_at: now - 60, quota: recentUsage, count: 2 },
      ]
    }
    return { data: { success: true, data } }
  })
  const root = createRootRoute()
  const dashboard = createRoute({
    getParentRoute: () => root,
    path: '/dashboard/$section',
    validateSearch: Route.options.validateSearch,
    component: () => (
      <SummaryCards
        user={{ id: 1, username: 'nova', role: 1, quota: quota ?? undefined }}
      />
    ),
  })
  const wallet = createRoute({
    getParentRoute: () => root,
    path: '/wallet',
    component: () => <h1>Wallet</h1>,
  })
  const router = createRouter({
    routeTree: root.addChildren([dashboard, wallet]),
    history: createMemoryHistory({
      initialEntries: [`/dashboard/overview${search}`],
    }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return router
}

test('opening the overview defaults to all metrics without a palette or a token breakdown request', async () => {
  showSummary()
  const options = within(
    await screen.findByRole('group', { name: 'Trend metric' })
  )
  expect(
    options.getByRole('button', { name: 'All', pressed: true })
  ).toBeVisible()
  expect(screen.queryByRole('group', { name: 'Chart color' })).toBeNull()
  await screen.findByRole('group', { name: 'Usage trend' })
  expect(vi.mocked(api.get).mock.calls.map(([path]) => path)).not.toContain(
    '/api/data/self/token-breakdown'
  )
})

test('an old color link restores the selected metric and keeps the period when switching to all', async () => {
  const router = showSummary('?tone=red&metric=input&unit=hour&range=7')
  const options = within(
    await screen.findByRole('group', { name: 'Trend metric' })
  )
  expect(
    options.getByRole('button', { name: 'Input', pressed: true })
  ).toBeVisible()
  await userEvent.click(options.getByRole('button', { name: 'All' }))
  await waitFor(() =>
    expect(router.state.location.search).toEqual({
      metric: 'all',
      range: 7,
      unit: 'hour',
    })
  )
})

test('hourly input and output share daily activity data and switch back to the full history', async () => {
  showSummary('?metric=input&unit=hour&range=7', 100, {}, 50)
  const options = within(
    await screen.findByRole('group', { name: 'Trend metric' })
  )
  const activity = () => screen.getByRole('region', { name: 'API activity' })
  const days = () =>
    within(
      within(activity()).getByRole('group', { name: 'Usage logs' })
    ).getAllByRole('button')
  await waitFor(() =>
    expect(activity()).toHaveAttribute('data-metric', 'input')
  )
  expect(days()).toHaveLength(7)
  expect(activity()).toHaveTextContent('Input tokens')
  expect(
    within(activity())
      .getAllByRole('definition')
      .slice(-2)
      .map((el) => el.textContent)
  ).toEqual(['200', '1.4K'])
  expect(
    within(activity()).getByRole('button', { name: /1,000 Input tokens/ })
  ).toBeVisible()
  await userEvent.click(options.getByRole('button', { name: 'Output' }))
  await waitFor(() =>
    expect(activity()).toHaveAttribute('data-metric', 'output')
  )
  expect(days()).toHaveLength(7)
  expect(
    within(activity())
      .getAllByRole('definition')
      .slice(-2)
      .map((el) => el.textContent)
  ).toEqual(['40', '280'])
  await userEvent.hover(
    within(activity()).getByRole('button', { name: /200 Output tokens/ })
  )
  expect(screen.getByRole('tooltip')).toHaveTextContent('200 Output tokens')
  await userEvent.click(options.getByRole('button', { name: 'All' }))
  await waitFor(() => expect(days()).toHaveLength(30))
  expect(activity()).toHaveAttribute('data-metric', 'tokens')
  expect(
    vi
      .mocked(api.get)
      .mock.calls.filter(([path]) => path === '/api/data/self/token-breakdown')
  ).toHaveLength(1)
})

test('missing breakdowns show a retry instead of a misleading total-token heatmap', async () => {
  showSummary('?metric=output&range=7', 100, {}, 50, false)
  expect(
    await screen.findByRole('button', { name: 'Failed to load usage. Retry' })
  ).toBeVisible()
  expect(screen.queryByRole('region', { name: 'API activity' })).toBeNull()
})

test('only the Go to wallet link is interactive inside the balance card', async () => {
  const router = showSummary()
  const card = within(
    await screen.findByRole('group', { name: 'Current Balance' })
  )
  const direct = card.getByRole('link', { name: 'Go to wallet' })
  expect(direct).toHaveAttribute('href', '/wallet')
  expect(card.getAllByRole('link')).toHaveLength(1)
  expect(card.queryByRole('button')).toBeNull()
  await userEvent.click(card.getByText('$198.94'))
  await userEvent.click(card.getByText('99.47M Credits'))
  expect(router.state.location.pathname).toBe('/dashboard/overview')
  expect(screen.queryByRole('dialog')).toBeNull()
  direct.focus()
  await userEvent.keyboard('{Enter}')
  expect(await screen.findByRole('heading', { name: 'Wallet' })).toBeVisible()
})

test.each([
  [136500, 'Estimated to last 136 days'],
  [1000, 'Estimated to last 1 day'],
  [500, 'Estimated to last less than a day'],
  [1000000, 'Estimated to last 1,000 days'],
] as const)(
  'the estimate for %i credits uses only consumption in the past 24 hours',
  async (quota, label) => {
    showSummary('', quota, {}, 1000)
    const balance = await screen.findByRole('group', {
      name: /Current Balance/,
    })
    const estimate = await within(balance).findByText(label)
    expect(estimate).toBeVisible()
    expect(estimate).toHaveAttribute(
      'title',
      'Based on Credits used in the past 24 hours.'
    )
  }
)

test('without recent consumption the wallet shows credits without guessing a duration', async () => {
  showSummary()
  await screen.findByRole('group', { name: 'Usage trend' })
  const balance = screen.getByRole('group', { name: /Current Balance/ })
  expect(balance).not.toHaveTextContent(/Estimated to last|days left/)
  expect(balance).toHaveTextContent('99.47M Credits')
})

test('a missing balance is not shown as a confirmed zero', async () => {
  showSummary('', null)
  const balance = await screen.findByRole('group', { name: /Current Balance/ })
  expect(balance).toHaveTextContent('—')
  expect(balance).not.toHaveTextContent('$0')
})

test.each([
  [0, 'BV 0'],
  [5000000, 'BV 25'],
] as const)(
  'the wallet applies the site currency and rate to %i credits',
  async (quota, amount) => {
    showSummary('', quota, {
      quota_display_type: 'CUSTOM',
      custom_currency_symbol: 'BV',
      custom_currency_exchange_rate: 2.5,
    })
    const balance = await screen.findByRole('group', {
      name: /Current Balance/,
    })
    expect(await within(balance).findByText(amount)).toBeVisible()
  }
)
