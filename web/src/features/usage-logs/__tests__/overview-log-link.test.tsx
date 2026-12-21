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
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest'

import { useOverviewLogLink } from '@/features/dashboard/lib/overview-log-link'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { Route as LogsRoute } from '@/routes/_authenticated/usage-logs/$section'
import { useAuthStore } from '@/stores/auth-store'

import { UsageLogs } from '..'

vi.mock('@lobehub/icons', () => ({}))

const start = new Date(2026, 2, 8).getTime() / 1000
const end = new Date(2026, 2, 9).getTime() / 1000 - 1
const model = 'vendor/gpt-5.4+fast'
const calls: string[] = []

function Overview() {
  const openLog = useOverviewLogLink()
  return (
    <>
      <button type='button' onClick={() => openLog(start, end, model)}>
        Model
      </button>
      <button type='button' onClick={() => openLog(start, end)}>
        Day
      </button>
    </>
  )
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'admin',
    role: ROLE.SUPER_ADMIN,
  })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    calls.push(url)
    let data: unknown = []
    if (url.includes('/stat?')) data = { quota: 0, rpm: 0, tpm: 0 }
    if (url.startsWith('/api/log/self?') || url.startsWith('/api/log?')) {
      data = { items: [], total: 0 }
    }
    return { data: { success: true, data } }
  })
})

afterEach(() => {
  cleanup()
  calls.length = 0
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
})

function renderPage(entry: string) {
  const root = createRootRoute()
  const auth = createRoute({ getParentRoute: () => root, id: '_authenticated' })
  const overview = createRoute({
    getParentRoute: () => auth,
    path: '/dashboard/overview',
    component: Overview,
  })
  const logs = createRoute({
    getParentRoute: () => auth,
    path: '/usage-logs/$section',
    validateSearch: LogsRoute.options.validateSearch,
    search: LogsRoute.options.search,
    component: UsageLogs,
  })
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([overview, logs])]),
    history: createMemoryHistory({ initialEntries: [entry] }),
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  onTestFinished(() => client.clear())
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return router
}

test.each(['Day', 'Model'])(
  '%s opens only the signed-in administrator’s own consumption logs, including on reload',
  async (mode) => {
    const router = renderPage('/dashboard/overview?page=3&model=old')
    await userEvent.click(await screen.findByText(mode))
    await waitFor(() => expect(calls).toContain('/api/data/self'))
    const { href } = router.state.location
    cleanup()
    renderPage(href)
    await waitFor(() =>
      expect(calls.filter((url) => url === '/api/data/self')).toHaveLength(2)
    )
    expect(calls).not.toContain('/api/data')
    expect(calls.some((url) => /^\/api\/log(?:\?|\/stat)/.test(url))).toBe(
      false
    )
    const requests = calls.filter((url) => url.startsWith('/api/log/self'))
    expect(requests.some((url) => url.includes('/self/stat?'))).toBe(true)
    expect(requests.some((url) => url.includes('/self?'))).toBe(true)
    for (const url of requests) {
      const params = new URLSearchParams(url.split('?')[1])
      expect(params.get('p')).toBe('1')
      expect(params.get('type')).toBe('2')
      expect(params.get('start_timestamp')).toBe(String(start))
      expect(params.get('end_timestamp')).toBe(String(end))
      expect(params.get('model_name')).toBe(mode === 'Model' ? model : null)
    }
  }
)

test('admin logs default to all users, and personal filters survive a new search', async () => {
  const router = renderPage('/usage-logs/common')
  await waitFor(() => expect(calls).toContain('/api/data'))
  await userEvent.click(screen.getByRole('combobox', { name: 'User' }))
  await userEvent.click(
    await screen.findByRole('option', { name: 'Only Mine' })
  )
  await waitFor(() => expect(calls).toContain('/api/data/self'))
  await userEvent.type(
    screen.getByRole('textbox', { name: 'Model Name' }),
    'chat{Enter}'
  )
  await waitFor(() =>
    expect(router.state.location.search).toMatchObject({
      scope: 'self',
      model: 'chat',
    })
  )
})
