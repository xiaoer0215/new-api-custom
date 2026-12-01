import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import { useAuthStore } from '@/stores/auth-store'

import { LogPageNavigation } from '../log-page-navigation'

afterEach(() => {
  useAuthStore.getState().auth.reset()
})

async function renderNavigation(
  path = '/usage-logs/common',
  admin?: object,
  user?: object
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['status'], {
    SidebarModulesAdmin: admin ? JSON.stringify(admin) : '',
  })
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'alice',
    role: 1,
    sidebar_modules: user ? JSON.stringify(user) : '',
  })
  const root = createRootRoute()
  const common = createRoute({
    getParentRoute: () => root,
    path: '/usage-logs/common',
    validateSearch: (search: Record<string, unknown>) => search,
    component: () => <LogPageNavigation current='common' />,
  })
  const audit = createRoute({
    getParentRoute: () => root,
    path: '/usage-logs/audit',
    component: () => <LogPageNavigation current='audit' />,
  })
  const router = createRouter({
    routeTree: root.addChildren([common, audit]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return router
}

describe('combined log navigation', () => {
  it('switches both routes using keyboard links and updates the selected tab', async () => {
    const router = await renderNavigation()
    const audit = await screen.findByRole('link', { name: 'Audit Logs' })
    expect(screen.getByRole('link', { name: 'Usage Logs' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    audit.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/usage-logs/audit')
    )
    expect(screen.getByRole('link', { name: 'Audit Logs' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    await userEvent.click(screen.getByRole('link', { name: 'Usage Logs' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/usage-logs/common')
    )
    expect(screen.getByRole('link', { name: 'Usage Logs' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('keeps existing filters when activating the current usage tab', async () => {
    const router = await renderNavigation(
      '/usage-logs/common?page=2&model=example'
    )
    const usage = await screen.findByRole('link', { name: 'Usage Logs' })
    await userEvent.click(usage)
    expect(router.state.location.search).toEqual({ page: 2, model: 'example' })
  })

  it.each([
    [{ console: { audit: false } }, undefined],
    [undefined, { console: { audit: false } }],
  ])(
    'hides the audit tab when admin or personal configuration disables it (%j, %j)',
    async (admin, user) => {
      await renderNavigation('/usage-logs/common', admin, user)
      expect(
        await screen.findByRole('link', { name: 'Usage Logs' })
      ).toBeVisible()
      expect(screen.queryByRole('link', { name: 'Audit Logs' })).toBeNull()
    }
  )

  it('supports the audit-only configuration without exposing usage navigation', async () => {
    await renderNavigation('/usage-logs/audit', { console: { log: false } })
    expect(
      await screen.findByRole('link', { name: 'Audit Logs' })
    ).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('link', { name: 'Usage Logs' })).toBeNull()
  })

  it('retains a title for bookmarked pages when both navigation modules are hidden', async () => {
    await renderNavigation('/usage-logs/audit', { console: { enabled: false } })
    expect(
      await screen.findByRole('heading', { name: 'Audit Logs' })
    ).toBeVisible()
    expect(screen.queryByRole('navigation', { name: 'Logs' })).toBeNull()
  })
})
