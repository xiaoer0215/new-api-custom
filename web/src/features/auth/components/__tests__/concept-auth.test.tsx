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
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { SignIn } from '../../sign-in'
import { SignUp } from '../../sign-up'
import type { SystemStatus } from '../../types'
import { AuthArtwork } from '../auth-artwork'
import { OAuthProviders } from '../oauth-providers'

let queryClient: QueryClient
const originalConfig = useSystemConfigStore.getState().config

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState({}, '', '/')
  useAuthStore.getState().auth.reset('complete')
  useSystemConfigStore
    .getState()
    .setConfig({ systemName: 'Configured Brand', hasCustomLogo: false })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.querySelector('#cf-turnstile')?.remove()
  queryClient.clear()
  useAuthStore.getState().auth.reset('idle')
  useSystemConfigStore.getState().setConfig(originalConfig)
  window.history.replaceState({}, '', '/')
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  i18next.removeResourceBundle('en', 'translation')
  i18next.addResourceBundle('en', 'translation', {})
})

async function renderAuth(path = '/sign-in', status: SystemStatus = {}) {
  window.history.replaceState({}, '', path)
  queryClient.setQueryData(['status'], status)
  const root = createRootRoute({ component: Outlet })
  const auth = createRoute({
    getParentRoute: () => root,
    id: '(auth)',
    component: Outlet,
  })
  const router = createRouter({
    routeTree: root.addChildren([
      auth.addChildren([
        createRoute({
          getParentRoute: () => auth,
          path: '/sign-in',
          component: SignIn,
        }),
        createRoute({
          getParentRoute: () => auth,
          path: '/sign-up',
          component: SignUp,
        }),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  await screen.findByRole('heading', { level: 1 })
  return router
}

describe('concept auth integration', () => {
  it('keeps language selection keyboard accessible and updates the selected language', async () => {
    await renderAuth()
    const trigger = screen.getByRole('button', { name: 'English' })
    trigger.focus()
    await userEvent.keyboard('{Enter}')
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Français' })
    )
    expect(
      await screen.findByRole('button', { name: 'Français' })
    ).toBeVisible()
    expect(localStorage.getItem('i18nextLng')).toBe('fr')
    await act(async () => {
      await i18next.changeLanguage('en')
    })
  })

  it('enables verification sending only after an email is entered and retains the resend cooldown', async () => {
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue({ data: { success: true } })
    await renderAuth('/sign-up', { email_verification: true })
    const send = screen.getByRole('button', { name: 'Send code' })
    expect(send).toBeDisabled()
    expect(
      screen.getByRole('textbox', { name: 'Verification code' })
    ).toHaveAttribute('autocomplete', 'one-time-code')
    await userEvent.type(
      screen.getByLabelText('Email (required for verification)'),
      'verification@example.com'
    )
    expect(send).toBeEnabled()
    await userEvent.click(send)
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith('/api/verification', {
        params: { email: 'verification@example.com', turnstile: '' },
      })
    )
    expect(await screen.findByRole('button', { name: /Resend/ })).toBeDisabled()
  })

  it('opens footer policies in a new tab and labels the home link clearly', async () => {
    await renderAuth('/sign-in', {
      privacy_policy_enabled: true,
      user_agreement_enabled: true,
    })
    const footer = screen.getByRole('navigation', { name: 'Information' })
    for (const name of ['Privacy', 'Terms']) {
      const link = within(footer).getByRole('link', { name })
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'href',
      '/'
    )
  })

  it('shows configured Telegram support in the header only and hides it when disabled', async () => {
    await renderAuth('/sign-in', {
      telegram_group_enabled: true,
      telegram_group_url: 'https://t.me/example',
      telegram_group_text: 'Community support',
    })
    const header = screen.getByRole('banner')
    const link = within(header).getByRole('link', { name: 'Community support' })
    expect(link).toHaveAttribute('href', 'https://t.me/example')
    expect(link).toHaveAttribute('target', '_blank')
    expect(
      within(screen.getByRole('contentinfo')).queryByRole('link', {
        name: 'Community support',
      })
    ).not.toBeInTheDocument()
    await act(async () => {
      queryClient.setQueryData(['status'], {
        telegram_group_enabled: false,
        telegram_group_url: 'https://t.me/example',
      })
    })
    await waitFor(() =>
      expect(
        within(header).queryByRole('link', { name: 'Community support' })
      ).not.toBeInTheDocument()
    )
  })
  it('shows recovery and account-switch text with the actual English translations', async () => {
    i18next.addResourceBundle('en', 'translation', en.translation, true, true)
    await renderAuth()
    expect(
      screen.getByRole('link', { name: 'Forgot password?' })
    ).toHaveAttribute('href', '/reset')
    await userEvent.click(
      screen.getByRole('link', { name: 'Create an account' })
    )
    expect(await screen.findByText('Already have an account?')).toBeVisible()
  })
  it('uses configured branding and preserves invitation and return path in the registration link', async () => {
    await renderAuth('/sign-in?aff=partner-42&redirect=%2Fpricing')
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'href',
      '/'
    )
    expect(
      screen.getByRole('link', { name: 'Configured Brand' })
    ).toHaveAttribute('href', '/')
    const link = screen.getByRole('link', { name: 'Create an account' })
    const url = new URL(link.getAttribute('href') || '', window.location.origin)
    expect(url.pathname).toBe('/sign-up')
    expect(url.searchParams.get('aff')).toBe('partner-42')
    expect(url.searchParams.get('redirect')).toBe('/pricing')
    await userEvent.click(link)
    expect(
      await screen.findByRole('heading', { name: 'A fresh start.' })
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeVisible()
  })

  it('hides the registration entry when the registration page is disabled', async () => {
    await renderAuth('/sign-in', { register_page_disabled: true })
    expect(
      screen.queryByRole('link', { name: 'Create an account' })
    ).not.toBeInTheDocument()
  })

  it('requires legal consent before password and third-party login can be used', async () => {
    await renderAuth('/sign-in', {
      user_agreement_enabled: true,
      privacy_policy_enabled: true,
      google_oauth: true,
    })
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Continue with Google' })
    ).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
    expect(
      screen.getByRole('button', { name: 'Continue with Google' })
    ).toBeEnabled()
    const footer = screen.getByRole('navigation', { name: 'Information' })
    expect(
      within(footer).getByRole('link', { name: 'Privacy' })
    ).toHaveAttribute('href', '/privacy-policy')
    expect(within(footer).getByRole('link', { name: 'Terms' })).toHaveAttribute(
      'href',
      '/user-agreement'
    )
  })

  it('submits the entered credentials through the existing login API and recovers from rejection', async () => {
    let finish!: (response: {
      data: { success: boolean; message: string }
    }) => void
    const post = vi.spyOn(api, 'post').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    await renderAuth()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Username or Email'), 'preview-user')
    await user.type(
      screen.getByLabelText('Password', { exact: true }),
      'Example-password-42'
    )
    const submit = screen.getByRole('button', { name: 'Sign in' })
    await user.click(submit)
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/api/user/login?turnstile=',
        { username: 'preview-user', password: 'Example-password-42' },
        { skipAuthRefresh: true }
      )
    )
    expect(submit).toBeDisabled()
    await act(async () =>
      finish({ data: { success: false, message: 'Invalid credentials' } })
    )
    await waitFor(() => expect(submit).toBeEnabled())
    expect(screen.getByRole('heading', { name: 'Welcome back.' })).toBeVisible()
  })

  it('honors a server login challenge even when normal and failed-login verification are both off', async () => {
    const user = userEvent.setup()
    const widget =
      vi.fn<
        (
          el: HTMLElement,
          options: { callback: (token: string) => void }
        ) => void
      >()
    vi.stubGlobal('turnstile', { render: widget })
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValueOnce({
        data: {
          success: false,
          message_key: 'Complete Turnstile verification to continue.',
          message: 'Verification required',
        },
      })
      .mockResolvedValue({ data: { success: false, message: 'Login failed' } })
    await renderAuth('/sign-in', {
      turnstile_check: true,
      turnstile_site_key: 'test-site',
      turnstile_scopes: {
        login_register: false,
        login_failures: false,
        account_security: false,
        checkin: false,
      },
      google_oauth: true,
    })
    await user.type(screen.getByLabelText('Username or Email'), 'preview-user')
    await user.type(
      screen.getByLabelText('Password', { exact: true }),
      'Example-password-42'
    )
    const submit = screen.getByRole('button', { name: 'Sign in' })
    expect(widget).not.toHaveBeenCalled()
    await user.click(submit)
    await waitFor(() => expect(widget).toHaveBeenCalledOnce())
    expect(
      screen.getByRole('button', { name: 'Continue with Google' })
    ).toBeEnabled()
    await user.click(submit)
    expect(post).toHaveBeenCalledOnce()
    act(() => widget.mock.calls[0][1].callback('verified'))
    await user.click(submit)
    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith(
        '/api/user/login?turnstile=verified',
        { username: 'preview-user', password: 'Example-password-42' },
        { skipAuthRefresh: true }
      )
    )
    await user.click(submit)
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('shows strength only while typing and enables password registration at Fair', async () => {
    await renderAuth('/sign-up')
    const user = userEvent.setup()
    const input = screen.getByLabelText('Password', { exact: true })
    const submit = screen.getByRole('button', { name: 'Create account' })
    expect(input).toHaveAttribute(
      'placeholder',
      'Enter password (8–32 characters)'
    )
    expect(screen.queryByRole('meter')).not.toBeInTheDocument()
    expect(submit).toBeDisabled()
    await user.type(input, '1232322')
    const meter = screen.getByRole('meter', { name: 'Password strength' })
    expect(meter).toHaveAttribute('aria-valuenow', '1')
    expect(meter).toHaveAttribute('aria-valuetext', 'Password too short')
    expect(screen.getByText('Password too short')).toBeVisible()
    expect(screen.queryByText('Add an English letter.')).not.toBeInTheDocument()
    expect(submit).toBeDisabled()
    await user.type(input, '2')
    expect(meter).toHaveAttribute('aria-valuetext', 'Password strength weak')
    expect(
      screen.getByText('Password strength: Password strength weak')
    ).toBeVisible()
    await user.type(input, '34424')
    expect(meter).toHaveAttribute('aria-valuenow', '2')
    expect(submit).toBeEnabled()
    expect(
      screen.queryByText('Try an uppercase letter or a symbol.')
    ).not.toBeInTheDocument()
    await user.type(input, '{Backspace}A!')
    expect(meter).toHaveAttribute('aria-valuenow', '3')
    expect(
      screen.queryByText('Try an uppercase letter.')
    ).not.toBeInTheDocument()
    await user.type(input, 'Bay')
    expect(meter).toHaveAttribute('aria-valuenow', '4')
    expect(
      screen.queryByText('Password requirements met')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('For a stronger password')
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Password requirement')).not.toBeInTheDocument()
    await user.clear(input)
    expect(screen.queryByRole('meter')).not.toBeInTheDocument()
    expect(submit).toBeDisabled()
  })

  it('counts Unicode characters for both registration inputs and does not silently truncate long passwords', async () => {
    await renderAuth('/sign-up')
    const user = userEvent.setup()
    const input = screen.getByLabelText('Password', { exact: true })
    const confirmation = screen.getByLabelText('Confirm password', {
      exact: true,
    })
    const submit = screen.getByRole('button', { name: 'Create account' })
    const password = '海🌊'.repeat(16)
    await user.click(input)
    await user.paste(password)
    expect(submit).toBeEnabled()
    await user.paste('A')
    expect(input).toHaveValue(`${password}A`)
    expect(
      screen.getByText('Password must contain between 8 and 32 characters.')
    ).toBeVisible()
    expect(submit).toBeDisabled()
    await user.keyboard('{Backspace}')
    await user.click(confirmation)
    await user.paste(`${password}A`)
    expect(submit).toBeDisabled()
    await user.keyboard('{Backspace}')
    expect(submit).toBeEnabled()
  })

  it('rejects mismatched registration passwords without sending a request', async () => {
    const post = vi.spyOn(api, 'post')
    await renderAuth('/sign-up')
    const user = userEvent.setup()
    await user.type(
      screen.getByLabelText('Username', { exact: true }),
      'preview-user'
    )
    await user.type(
      screen.getByLabelText('Password', { exact: true }),
      'Example-password-42'
    )
    await user.type(
      screen.getByLabelText('Confirm password', { exact: true }),
      'Different-password-42'
    )
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() =>
      expect(
        screen.getByLabelText('Confirm password', { exact: true })
      ).toHaveAttribute('aria-invalid', 'true')
    )
    expect(post).not.toHaveBeenCalled()
  })

  it('retains required email verification fields when enabled by the backend', async () => {
    await renderAuth('/sign-up', { email_verification: true })
    expect(
      screen.getByLabelText('Email (required for verification)')
    ).toHaveAttribute('type', 'email')
    expect(screen.getByLabelText('Verification code')).toHaveAttribute(
      'autocomplete',
      'one-time-code'
    )
    expect(screen.getByRole('button', { name: 'Send code' })).toBeDisabled()
  })

  it('hides password fields and their divider when password login is disabled', async () => {
    await renderAuth('/sign-in', {
      password_login_enabled: false,
      discord_oauth: true,
    })
    expect(
      screen.queryByLabelText('Password', { exact: true })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('or sign in with')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Continue with Discord' })
    ).toBeVisible()
  })
})

describe('concept provider choices', () => {
  it('shows enabled providers with readable names and automatically adds Telegram when enabled', () => {
    const view = render(
      <OAuthProviders
        appearance='concept'
        showDivider
        status={{
          google_oauth: true,
          github_oauth: true,
          discord_oauth: true,
          linuxdo_oauth: true,
        }}
      />
    )
    expect(
      screen
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual([
      'Continue with Google',
      'Continue with GitHub',
      'Continue with Discord',
      'Continue with LinuxDO',
    ])
    view.rerender(
      <OAuthProviders
        appearance='concept'
        showDivider
        status={{ telegram_oauth: true }}
      />
    )
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByText('Telegram', { selector: 'span' })).toBeVisible()
    view.rerender(
      <OAuthProviders appearance='concept' showDivider status={null} />
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByText('or sign in with')).not.toBeInTheDocument()
  })

  it('starts Google authorization on one click through the real OAuth flow', async () => {
    const post = vi.spyOn(api, 'post').mockImplementation(async (url) => ({
      data:
        url === '/api/oauth/state'
          ? { success: true, data: 'test-oauth-state' }
          : { success: true },
    }))
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    render(
      <OAuthProviders
        appearance='concept'
        status={{ google_oauth: true, google_client_id: 'test-google-client' }}
      />
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Continue with Google' })
    )
    await waitFor(() => expect(open).toHaveBeenCalled())
    expect(post).toHaveBeenCalledWith(
      '/api/oauth/state',
      expect.objectContaining({ provider: 'google', intent: 'login' }),
      expect.any(Object)
    )
    const url = new URL(String(open.mock.calls[0][0]))
    expect(url.hostname).toBe('accounts.google.com')
    expect(url.searchParams.get('client_id')).toBe('test-google-client')
    expect(url.searchParams.get('state')).toBe('test-oauth-state')
  })
})

describe('artwork motion controls', () => {
  it('honors reduced-motion preferences and disables the animation control', () => {
    render(<AuthArtwork />)
    expect(
      screen.getByRole('button', { name: 'Reduced motion' })
    ).toBeDisabled()
  })

  it('supports pausing and restarting animation using the keyboard', async () => {
    const original = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...original(query),
      matches: false,
    }))
    render(<AuthArtwork />)
    const user = userEvent.setup()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Pause motion' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Play motion' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await user.keyboard('{Enter}')
    expect(
      screen.getByRole('button', { name: 'Pause motion' })
    ).toHaveAttribute('aria-pressed', 'false')
  })
})
