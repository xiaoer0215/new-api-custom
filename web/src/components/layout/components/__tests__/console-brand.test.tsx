import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import { LayoutProvider } from '@/context/layout-provider'

import { AppSidebar } from '../app-sidebar'
import { Header } from '../header'

function renderConsole(width: number) {
  vi.stubGlobal('innerWidth', width)
  const client = new QueryClient()
  client.setQueryData(['status'], { system_name: 'Test Console' })
  const root = createRootRoute({
    component: () => (
      <LayoutProvider>
        <SidebarProvider>
          <Header />
          <AppSidebar />
        </SidebarProvider>
      </LayoutProvider>
    ),
  })
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

afterEach(() => vi.unstubAllGlobals())

it('shows the mobile home link only inside the open navigation drawer', async () => {
  renderConsole(390)
  const header = await screen.findByRole('banner')
  expect(within(header).queryByRole('link', { name: 'Go to home' })).toBeNull()
  await userEvent.click(
    within(header).getByRole('button', { name: 'Toggle Sidebar' })
  )
  const drawer = await screen.findByRole('dialog')
  const brand = within(drawer).getByRole('link', { name: 'Go to home' })
  expect(brand).toHaveAttribute('href', '/')
  expect(within(brand).getByRole('img', { name: 'Logo' })).toBeVisible()
  await userEvent.click(
    within(drawer).getByRole('button', { name: 'Close menu' })
  )
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.queryByRole('link', { name: 'Go to home' })).toBeNull()
})

it('keeps a single home link in the desktop header at the sidebar breakpoint', async () => {
  renderConsole(768)
  const header = await screen.findByRole('banner')
  expect(screen.getAllByRole('link', { name: 'Go to home' })).toEqual([
    within(header).getByRole('link', { name: 'Go to home' }),
  ])
})
