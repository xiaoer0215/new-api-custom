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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { defaultBotProtectionValues } from '../bot-protection-config'
import { BotProtectionSection } from '../bot-protection-section'

let client: QueryClient
function settingsResponse() {
  return {
    data: {
      success: true,
      data: {
        ...defaultBotProtectionValues,
        secret_configured: true,
        site_key: 'public-site',
        enabled: true,
      },
    },
  }
}
function Fixture() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <QueryClientProvider client={client}>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <BotProtectionSection />
      </SettingsPageProvider>
    </QueryClientProvider>
  )
}
beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  localStorage.clear()
  vi.spyOn(api, 'get').mockResolvedValue(settingsResponse())
})
afterEach(() => {
  client.clear()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('bot protection settings', () => {
  it('saves independent verification scopes and rate rules together while retaining the configured secret', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue(settingsResponse())
    const user = userEvent.setup()
    render(<Fixture />)
    await screen.findByRole('switch', { name: 'Verify login and registration' })
    expect(screen.getByLabelText('Secret Key')).toHaveValue('')
    await user.click(
      screen.getByRole('switch', { name: 'Verify login and registration' })
    )
    await user.click(
      screen.getByRole('switch', {
        name: 'Limit verification emails and password changes',
      })
    )
    await user.click(
      screen.getByRole('switch', {
        name: 'Block recovery involving too many accounts',
      })
    )
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/api/option/bot-protection',
        expect.objectContaining({
          enabled: true,
          site_key: 'public-site',
          secret_key: '',
          policy: expect.objectContaining({
            login_register: false,
            account_security: true,
            checkin: true,
            rate_limit_enabled: true,
            recovery_guard_enabled: true,
            same_ip_interval_seconds: 60,
            changed_ip_interval_seconds: 300,
          }),
        })
      )
    )
  })

  it('rejects changed-IP limits weaker than same-IP limits without saving', async () => {
    const put = vi.spyOn(api, 'put')
    const user = userEvent.setup()
    render(<Fixture />)
    const field = await screen.findByRole('spinbutton', {
      name: 'Changed IP: minimum interval (seconds)',
    })
    await user.clear(field)
    await user.type(field, '30')
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    expect(
      await screen.findByText(
        'Changed-IP limits must be at least as strict as same-IP limits.'
      )
    ).toBeVisible()
    expect(put).not.toHaveBeenCalled()
  })

  it('keeps a failed initial load from saving defaults and offers retry', async () => {
    vi.mocked(api.get)
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValue(settingsResponse())
    const put = vi.spyOn(api, 'put')
    const user = userEvent.setup()
    render(<Fixture />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Failed to load bot protection settings.'
    )
    expect(
      screen.queryByRole('button', { name: 'Save Changes' })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(
      await screen.findByRole('switch', { name: 'Verify daily check-in' })
    ).toBeChecked()
    expect(put).not.toHaveBeenCalled()
  })

  it('shows save failure and keeps the edited value available for retry', async () => {
    const put = vi.spyOn(api, 'put').mockRejectedValue(new Error('Offline'))
    const error = vi.spyOn(toast, 'error')
    const success = vi.spyOn(toast, 'success')
    const user = userEvent.setup()
    render(<Fixture />)
    const toggle = await screen.findByRole('switch', {
      name: 'Verify daily check-in',
    })
    await user.click(toggle)
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(error).toHaveBeenCalled())
    expect(put).toHaveBeenCalledTimes(1)
    expect(toggle).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeEnabled()
    expect(success).not.toHaveBeenCalled()
  })
})
