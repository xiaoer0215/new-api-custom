import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router'
import { render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { afterEach, expect, it } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import { useSidebarData } from '@/hooks/use-sidebar-data'
import { ROLE } from '@/lib/roles'
import { STATUS_QUERY_KEY } from '@/lib/status-query'

import { OPERATIONS_VIEW } from '../../config/operations.config'
import { NavGroup } from '../nav-group'

const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})
afterEach(() => client.clear())

it('links the admin operations entry to the overview', () => {
  client.setQueryData(STATUS_QUERY_KEY, { SidebarModulesAdmin: '' })
  const { result } = renderHook(() => useSidebarData(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
  const admin = result.current.navGroups.find((group) => group.id === 'admin')
  const entry = admin?.items.find((item) => item.title === 'Operations center')
  expect(entry).toMatchObject({
    url: '/admin/ops-center',
    requiredRole: ROLE.ADMIN,
  })
})

it('opens both operations groups and lets users toggle each independently', async () => {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/admin/ops-center'] }),
  })
  await router.load()
  const i18n = createInstance()
  await i18n.init({ lng: 'en', resources: {} })
  const groups = OPERATIONS_VIEW.getNavGroups(i18n.t, {})
  render(
    <RouterContextProvider router={router}>
      <SidebarProvider>
        <NavGroup {...groups[0]} />
      </SidebarProvider>
    </RouterContextProvider>
  )

  const accounts = screen.getByRole('button', {
    name: 'Accounts and upstreams',
  })
  const channels = screen.getByRole('button', { name: 'Operations center' })
  expect(accounts).toHaveAttribute('aria-expanded', 'true')
  expect(channels).toHaveAttribute('aria-expanded', 'true')
  const overview = screen.getByRole('link', { name: 'Operations overview' })
  const audit = screen.getByRole('link', { name: 'Chanshui fingerprint audit' })
  expect(overview).toHaveAttribute('aria-current', 'page')
  expect(audit).toHaveAttribute('href', '/admin/channel-operations')
  await userEvent.click(accounts)
  expect(accounts).toHaveAttribute('aria-expanded', 'false')
  expect(channels).toHaveAttribute('aria-expanded', 'true')
  await userEvent.keyboard('{Enter}')
  expect(accounts).toHaveAttribute('aria-expanded', 'true')
})
