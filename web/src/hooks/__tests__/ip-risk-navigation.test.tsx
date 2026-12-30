import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { checkIsActive } from '@/components/layout/lib/url-utils'
import {
  parseSidebarModulesAdmin,
  serializeSidebarModulesAdmin,
} from '@/features/system-settings/maintenance/config'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { useSidebarView } from '../use-sidebar-view'

afterEach(() => {
  cleanup()
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function SidebarLinks() {
  const { navGroups } = useSidebarView()
  return navGroups.flatMap((group) =>
    group.items.map((item) => (
      <a
        key={item.title}
        href={String(item.url)}
        aria-current={
          checkIsActive('/admin/ip-risk?tab=events', item) ? 'page' : undefined
        }
      >
        {item.title}
      </a>
    ))
  )
}

it.each([
  [ROLE.ADMIN, { enabled: true }, true],
  [ROLE.ADMIN, { enabled: true, ip_risk: false }, false],
  [ROLE.SUPER_ADMIN, { enabled: false, ip_risk: true }, false],
  [ROLE.USER, { enabled: true, ip_risk: true }, false],
] as const)(
  'filters IP risk in the security sidebar for role %s and %j',
  async (role, admin, visible) => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: {} },
    })
    useAuthStore.getState().auth.setUser({ id: 1, username: 'alice', role })
    const client = new QueryClient()
    const config = parseSidebarModulesAdmin(JSON.stringify({ admin }))
    client.setQueryData(['status'], {
      SidebarModulesAdmin: serializeSidebarModulesAdmin(config),
    })
    const router = createRouter({
      routeTree: createRootRoute({ component: SidebarLinks }),
      history: createMemoryHistory({
        initialEntries: ['/admin/ip-risk?tab=events'],
      }),
    })
    await router.load()
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    )
    expect(
      await screen.findByRole('link', { name: 'Prompt audit' })
    ).toBeInTheDocument()
    const risk = screen.queryByRole('link', { name: 'IP risk control' })
    if (visible) {
      expect(risk).toHaveAttribute('href', '/admin/ip-risk')
      expect(risk).toHaveAttribute('aria-current', 'page')
    } else {
      expect(risk).not.toBeInTheDocument()
    }
  }
)
