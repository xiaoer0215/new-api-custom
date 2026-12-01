import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { useAuthStore } from '@/stores/auth-store'

import { PublicHeader } from '../public-header'
import { TopNav } from '../top-nav'

async function renderNavigation(
  component: React.ReactNode,
  status = {},
  pathname = '/'
) {
  useAuthStore.getState().auth.reset('complete')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(['status'], status)
  const root = createRootRoute({ component: Outlet })
  const page = createRoute({
    getParentRoute: () => root,
    path: pathname,
    component: () => component,
  })
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [pathname] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return screen.findByRole('button', { name: 'Toggle navigation menu' })
}

describe('shared navigation', () => {
  it('shows the current destination as text and opens the configured links from the keyboard', async () => {
    const trigger = await renderNavigation(
      <TopNav
        links={[
          { title: 'Console', href: '/dashboard' },
          { title: 'Docs', href: 'https://docs.example.test', external: true },
        ]}
      />,
      {},
      '/dashboard'
    )
    expect(trigger).toHaveTextContent('Console')
    trigger.focus()
    await userEvent.keyboard('{Enter}')
    const menu = await screen.findByRole('menu')
    expect(
      within(menu).getByRole('menuitem', { name: 'Docs' })
    ).toHaveAttribute('target', '_blank')
    await userEvent.keyboard('{Escape}')
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('preserves disabled links and calls the navigation guard before following a menu link', async () => {
    const guard = vi.fn((event: React.MouseEvent<HTMLAnchorElement>) =>
      event.preventDefault()
    )
    const trigger = await renderNavigation(
      <TopNav
        onLinkClick={guard}
        links={[
          { title: 'Models', href: '/pricing', requiresAuth: true },
          { title: 'Disabled', href: '/disabled', disabled: true },
        ]}
      />
    )
    await userEvent.click(trigger)
    const menu = await screen.findByRole('menu')
    expect(
      within(menu).getByRole('menuitem', { name: 'Disabled' })
    ).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(
      within(menu).getByRole('menuitem', { name: 'Models' })
    )
    expect(guard).toHaveBeenCalledOnce()
    expect(guard.mock.calls[0][0].defaultPrevented).toBe(true)
  })

  it('uses backend visibility and retains the sign-in prompt for a restricted public link', async () => {
    const trigger = await renderNavigation(
      <PublicHeader showNotifications={false} />,
      {
        HeaderNavModules: JSON.stringify({
          home: true,
          console: false,
          docs: false,
          about: false,
          pricing: { enabled: true, requireAuth: true },
        }),
      }
    )
    await userEvent.click(trigger)
    const menu = await screen.findByRole('menu')
    expect(
      within(menu).queryByRole('menuitem', { name: 'Console' })
    ).not.toBeInTheDocument()
    await userEvent.click(
      within(menu).getByRole('menuitem', { name: 'Model catalog' })
    )
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Sign in required'
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
