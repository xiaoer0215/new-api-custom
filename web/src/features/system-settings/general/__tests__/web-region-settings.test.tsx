import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { SystemBehaviorSection } from '../system-behavior-section'

afterEach(() => vi.restoreAllMocks())

it.each([false, true])(
  'saves the changed region restriction from initial value %s',
  async (enabled) => {
    const put = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ data: { success: true } })
    function Fixture() {
      const [container, setContainer] = useState<HTMLDivElement | null>(null)
      return (
        <>
          <div ref={setContainer} />
          <SettingsPageProvider actionsContainer={container}>
            <SystemBehaviorSection
              defaultValues={{
                DefaultCollapseSidebar: false,
                DemoSiteEnabled: false,
                SelfUseModeEnabled: false,
                HideLanguageSwitcher: false,
                ShowProfilePasswordSetup: true,
                WebRegionRestrictionEnabled: enabled,
                WebRegionRestrictedCountries: 'CN',
              }}
            />
          </SettingsPageProvider>
        </>
      )
    }
    const client = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    })
    const router = createRouter({
      routeTree: createRootRoute({ component: Fixture }),
      history: createMemoryHistory(),
    })
    const view = render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    )
    try {
      const toggle = await screen.findByRole('switch', {
        name: 'Restrict website access by region',
      })
      expect(toggle).toHaveAttribute('aria-checked', String(enabled))
      const countries = screen.getByRole('combobox', {
        name: 'Search countries or region codes',
      })
      await userEvent.type(countries, 'Japan')
      await userEvent.click(
        await screen.findByRole('option', { name: 'Japan (JP)' })
      )
      await userEvent.click(toggle)
      expect(toggle).toHaveAttribute('aria-checked', String(!enabled))
      await userEvent.click(
        screen.getByRole('button', { name: 'Save Changes' })
      )
      expect(
        screen
          .queryAllByText(/Invalid input|Select at least/)
          .map((element) => element.textContent)
      ).toEqual([])
      await waitFor(() =>
        expect(put).toHaveBeenCalledWith('/api/option/', {
          key: 'WebRegionRestrictionEnabled',
          value: !enabled,
        })
      )
      expect(put).toHaveBeenCalledWith('/api/option/', {
        key: 'WebRegionRestrictedCountries',
        value: 'CN,JP',
      })
      expect(put).toHaveBeenCalledTimes(2)
      expect(put.mock.calls[0][1]).toEqual(
        enabled
          ? { key: 'WebRegionRestrictionEnabled', value: false }
          : { key: 'WebRegionRestrictedCountries', value: 'CN,JP' }
      )
    } finally {
      view.unmount()
      client.clear()
    }
  }
)
