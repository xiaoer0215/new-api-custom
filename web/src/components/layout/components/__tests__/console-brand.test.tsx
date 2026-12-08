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
import { api } from '@/lib/http-client'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { AppSidebar } from '../app-sidebar'
import { Header } from '../header'

function renderConsole(width: number, customLogo = false) {
  vi.stubGlobal('innerWidth', width)
  useSystemConfigStore.getState().setConfig({
    logo: customLogo ? '/uploads/logo/brand.png' : '/logo.png',
    hasCustomLogo: customLogo,
  })
  const client = new QueryClient()
  client.setQueryData(['status'], {
    system_name: 'Test Console',
    version: 'v1.0.18',
  })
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
  return router
}

afterEach(() => {
  vi.restoreAllMocks()
  useAuthStore.getState().auth.setUser(null)
  vi.unstubAllGlobals()
  useSystemConfigStore.getState().setConfig({
    logo: '/logo.png',
    hasCustomLogo: false,
  })
})

it('shows the mobile home link only inside the open navigation drawer', async () => {
  const router = renderConsole(390)
  const header = await screen.findByRole('banner')
  expect(within(header).queryByRole('link', { name: 'Go to home' })).toBeNull()
  await userEvent.click(
    within(header).getByRole('button', { name: 'Toggle Sidebar' })
  )
  const drawer = await screen.findByRole('dialog')
  const brand = within(drawer).getByRole('link', { name: 'Go to home' })
  expect(brand).toHaveAttribute('href', '/')
  expect(within(brand).getByRole('img', { name: 'Logo' })).toBeVisible()
  expect(within(brand).getByRole('img').parentElement).toHaveClass('size-8')
  expect(within(brand).getByText('Test Console')).toHaveClass(
    'text-[16px]',
    'font-semibold'
  )
  const version = within(drawer).getByText('v1.0.18')
  const navigate = vi.spyOn(router, 'navigate')
  await userEvent.click(version)
  expect(await screen.findByText('Current version')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull()
  expect(navigate).not.toHaveBeenCalled()
  await userEvent.keyboard('{Escape}')
  expect(drawer).toBeVisible()
  await userEvent.click(
    within(drawer).getByRole('button', { name: 'Close menu' })
  )
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.queryByRole('link', { name: 'Go to home' })).toBeNull()
})

it('keeps a single home link in the desktop header at the sidebar breakpoint', async () => {
  renderConsole(768)
  const header = await screen.findByRole('banner')
  const brand = within(header).getByRole('link', { name: 'Go to home' })
  expect(brand).toHaveClass('hover:bg-transparent')
  expect(within(header).getByText('Test Console')).toHaveClass(
    'md:text-[18px]',
    'font-semibold'
  )
  const version = within(header).getByText('v1.0.18')
  expect(version).toBeVisible()
  expect(screen.getAllByRole('link', { name: 'Go to home' })).toEqual([
    within(header).getByRole('link', { name: 'Go to home' }),
  ])
  const icon = within(header).getByRole('img', { name: 'Logo' })
  expect(icon.parentElement).toHaveClass('md:size-9')
  await userEvent.click(
    within(header).getByRole('button', { name: 'Toggle Sidebar' })
  )
  expect(icon.parentElement).toHaveClass('size-8')
  expect(icon.parentElement).not.toHaveClass('md:size-9')
  expect(within(header).queryByText('v1.0.18')).toBeNull()
})

it('fits a transparent custom logo to its artwork and places the console version beside it', async () => {
  renderConsole(1098, true)
  const header = await screen.findByRole('banner')
  const logo = within(header).getByRole('img', { name: 'Logo' })
  expect(logo).toHaveClass('w-auto')
  expect(logo.parentElement).toHaveClass('w-fit', 'justify-start', 'max-w-36')
  const version = within(header).getByText('v1.0.18')
  expect(version).toBeVisible()
  expect(version.closest('a')).toBeNull()
  expect(logo.closest('a')).toHaveAttribute('href', '/')
})

it('checks the configured release when root opens the version panel and requires confirmation before installing', async () => {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, role: ROLE.SUPER_ADMIN, username: 'root' })
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: {
        configured: true,
        worker_ready: true,
        repository: 'example/fork',
        current_version: 'v1.0.18',
        latest_version: 'v1.0.19',
        update_available: true,
      },
    },
  })
  renderConsole(1098)
  const trigger = await screen.findByRole('button', { name: 'v1.0.18' })
  expect(post).not.toHaveBeenCalledWith('/api/custom-update/check')
  await userEvent.click(trigger)
  expect(await screen.findByText('Update available')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Changelog' })).toHaveAttribute(
    'href',
    'https://github.com/example/fork/releases/tag/v1.0.19'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Update' }))
  const confirm = await screen.findByRole('alertdialog')
  expect(confirm).toHaveTextContent('v1.0.19')
  await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }))
  expect(post).not.toHaveBeenCalledWith(
    '/api/custom-update/apply',
    expect.anything()
  )
})

it('shows the GitHub access reason returned by the update service', async () => {
  useAuthStore.getState().auth.setUser({
    id: 1,
    role: ROLE.SUPER_ADMIN,
    username: 'root',
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: {
        configured: true,
        worker_ready: false,
        repository: 'example/private-fork',
        current_version: 'v1.0.18',
        check_failed: true,
        check_error: 'access_denied',
        release_access_denied: true,
      },
    },
  })
  renderConsole(1098)
  await userEvent.click(await screen.findByRole('button', { name: 'v1.0.18' }))
  expect(
    await screen.findByText(
      'GitHub denied access. For a private repository, set CUSTOM_UPDATE_GITHUB_TOKEN with Contents read permission.'
    )
  ).toBeVisible()
})
