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
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import { api } from '@/lib/api'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { ForgotPassword } from '..'
import { ResetPasswordConfirm } from '../../reset-password-confirm'
import type { SystemStatus } from '../../types'

let client: QueryClient
const originalConfig = useSystemConfigStore.getState().config
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  i18next.addResourceBundle('en', 'translation', en.translation, true, true)
  useSystemConfigStore.getState().setConfig({ systemName: 'Recovery Brand' })
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})
afterEach(() => {
  cleanup()
  client.clear()
  useSystemConfigStore.getState().setConfig(originalConfig)
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  i18next.removeResourceBundle('en', 'translation')
  i18next.addResourceBundle('en', 'translation', {})
})

async function renderRecovery(
  component = ForgotPassword,
  status: SystemStatus = {}
) {
  client.setQueryData(['status'], status)
  const root = createRootRoute({ component: Outlet })
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/reset', component }),
      createRoute({
        getParentRoute: () => root,
        path: '/sign-in',
        component: () => <h1>Login destination</h1>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/reset'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  await screen.findByRole('heading', { level: 1 })
}

describe('password recovery in the shared auth design', () => {
  it('shows recovery instructions and shared navigation without a registration switch', async () => {
    await renderRecovery()
    expect(
      screen.getByRole('heading', { name: i18next.t('Forgot password') })
    ).toBeVisible()
    expect(
      screen.getByText(
        i18next.t(
          'Enter your registered email and we will send you a link to reset your password.'
        )
      )
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'href',
      '/'
    )
    expect(
      screen.queryByRole('link', { name: 'Create an account' })
    ).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('link', { name: i18next.t('Sign in') })
    )
    expect(
      await screen.findByRole('heading', { name: 'Login destination' })
    ).toBeVisible()
  })

  it('sends the entered email through the existing endpoint and disables resend during cooldown', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue({ data: { success: true } })
    await renderRecovery()
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Email' }),
      'recovery@example.com'
    )
    await userEvent.click(
      screen.getByRole('button', { name: i18next.t('Send reset email') })
    )
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith('/api/reset_password', {
        params: { email: 'recovery@example.com', turnstile: '' },
      })
    )
    expect(await screen.findByRole('button', { name: /Resend/ })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('')
  })

  it('does not send a reset email when the address is invalid', async () => {
    const get = vi.spyOn(api, 'get')
    await renderRecovery()
    const email = screen.getByRole('textbox', { name: 'Email' })
    await userEvent.type(email, 'invalid-address')
    await userEvent.click(
      screen.getByRole('button', { name: i18next.t('Send reset email') })
    )
    expect(email).toBeInvalid()
    expect(get).not.toHaveBeenCalled()
  })

  it('keeps submission disabled when human verification is required', async () => {
    await renderRecovery(ForgotPassword, {
      turnstile_check: true,
      turnstile_site_key: 'test-site-key',
    })
    expect(
      screen.getByRole('button', { name: i18next.t('Send reset email') })
    ).toBeDisabled()
  })

  it('shows an invalid-link warning and disables password reset without a token', async () => {
    const post = vi.spyOn(api, 'post')
    await renderRecovery(() => <ResetPasswordConfirm />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      i18next.t('Invalid reset link, please request a new password reset.')
    )
    expect(
      screen.getByRole('button', {
        name: i18next.t('auth.resetPasswordConfirm.confirm'),
      })
    ).toBeDisabled()
    expect(post).not.toHaveBeenCalled()
  })

  it('allows recovery when its scope is off even if login verification is enabled', async () => {
    await renderRecovery(ForgotPassword, {
      turnstile_check: true,
      turnstile_site_key: 'test-site-key',
      turnstile_scopes: {
        login_register: true,
        account_security: false,
        checkin: true,
      },
    })
    expect(
      screen.getByRole('button', { name: i18next.t('Send reset email') })
    ).toBeEnabled()
  })

  it('shows environment risk without linked accounts and retains the form after rejection', async () => {
    vi.spyOn(api, 'get').mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 403,
        data: {
          success: false,
          code: 'BOT-403',
          accounts: ['a***@example.com'],
          retry_after: 86400,
        },
      },
    })
    const errorToast = vi.spyOn(toast, 'error')
    await renderRecovery()
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Email' }),
      'recovery@example.com'
    )
    await userEvent.click(
      screen.getByRole('button', { name: i18next.t('Send reset email') })
    )
    await waitFor(() =>
      expect(errorToast).toHaveBeenCalledWith(
        'Environment security risk detected. Please try again in 24 hours.'
      )
    )
    expect(
      screen.getByRole('button', { name: i18next.t('Send reset email') })
    ).toBeEnabled()
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue(
      'recovery@example.com'
    )
  })

  it('resets only after confirmation and lets the user return to login after success', async () => {
    const user = userEvent.setup()
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: { success: true, data: 'Example-Reset-Password' },
    })
    await renderRecovery(() => (
      <ResetPasswordConfirm
        email='recovery@example.com'
        token='example-reset-token'
      />
    ))
    expect(post).not.toHaveBeenCalled()
    await user.click(
      screen.getByRole('button', {
        name: i18next.t('auth.resetPasswordConfirm.confirm'),
      })
    )
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/api/user/reset',
        { email: 'recovery@example.com', token: 'example-reset-token' },
        { skipBusinessError: true }
      )
    )
    expect(await screen.findByLabelText(i18next.t('New password'))).toHaveValue(
      'Example-Reset-Password'
    )
    expect(
      screen.getByRole('button', { name: i18next.t('Copy') })
    ).toBeEnabled()
    await user.click(
      screen.getByRole('button', {
        name: i18next.t('auth.resetPasswordConfirm.backToLogin'),
      })
    )
    expect(
      await screen.findByRole('heading', { name: 'Login destination' })
    ).toBeVisible()
  })
})
