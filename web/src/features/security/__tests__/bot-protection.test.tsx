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
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SecurityKeyCard } from '../components/security-key-card'

afterEach(() => {
  vi.restoreAllMocks()
  delete window.turnstile
  document.querySelector('#cf-turnstile')?.remove()
})

it('requires a fresh human-verification token after sending a security-key code and includes it when saving', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['status'], {
    turnstile_check: true,
    turnstile_site_key: 'site',
    turnstile_scopes: { account_security: true },
  })
  const renderWidget = vi.fn().mockReturnValue('key-widget')
  window.turnstile = { render: renderWidget, remove: vi.fn() }
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: { has_security_key: false, has_email: true, locked_until: 0 },
    },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: {} } })
  const user = userEvent.setup()
  const view = render(
    <QueryClientProvider client={client}>
      <SecurityKeyCard email='user@example.com' onBindEmail={vi.fn()} />
    </QueryClientProvider>
  )
  await user.click(screen.getByRole('button', { name: 'Set payment password' }))
  const dialog = screen.getByRole('dialog', { name: 'Set payment password' })
  expect(
    within(dialog).getByRole('button', { name: 'Send code' })
  ).toBeDisabled()
  await waitFor(() => expect(renderWidget).toHaveBeenCalled())
  const firstOptions = renderWidget.mock.calls[0]?.[1] as Record<
    string,
    (token: string) => void
  >
  act(() => firstOptions.callback?.('send-token'))
  await user.click(within(dialog).getByRole('button', { name: 'Send code' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/user/security-key/send-code',
      undefined,
      expect.objectContaining({ params: { turnstile: 'send-token' } })
    )
  )
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: 'Resend codes' })
    ).toBeDisabled()
  )
  await user.type(
    within(dialog).getByLabelText('New payment password'),
    '9vK2x7'
  )
  await user.type(
    within(dialog).getByLabelText('Confirm payment password'),
    '9vK2x7'
  )
  await user.type(
    within(dialog).getByLabelText('Email verification code'),
    '123456'
  )
  expect(
    within(dialog).getByRole('button', { name: 'Set payment password' })
  ).toBeDisabled()
  const lastOptions = renderWidget.mock.calls.at(-1)?.[1] as Record<
    string,
    (token: string) => void
  >
  act(() => lastOptions.callback?.('save-token'))
  await user.click(
    within(dialog).getByRole('button', { name: 'Set payment password' })
  )
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/user/security-key',
      expect.objectContaining({ verification_code: '123456' }),
      expect.objectContaining({ params: { turnstile: 'save-token' } })
    )
  )
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  view.unmount()
  client.clear()
})
