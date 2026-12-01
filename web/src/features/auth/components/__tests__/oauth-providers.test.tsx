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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { OAuthProviders } from '../oauth-providers'

vi.mock('../../hooks/use-oauth-login', () => ({
  useOAuthLogin: () => ({
    isLoading: false,
    githubButtonText: '',
    githubButtonDisabled: false,
    handleGitHubLogin: vi.fn(),
    handleGoogleLogin: vi.fn(),
    handleDiscordLogin: vi.fn(),
    handleOIDCLogin: vi.fn(),
    handleLinuxDOLogin: vi.fn(),
    handleTelegramLogin: vi.fn(),
    handleCustomOAuthLogin: vi.fn(),
  }),
}))

describe('OAuthProviders', () => {
  it('renders each quick-login provider once and keeps it clickable', async () => {
    const user = userEvent.setup()
    const handleLogin = vi.fn()

    render(
      <OAuthProviders
        status={null}
        additionalProviders={[
          {
            key: 'test-provider',
            label: 'Continue with Test Provider',
            onClick: handleLogin,
          },
        ]}
      />
    )

    expect(
      screen.getAllByRole('button', {
        name: 'Continue with Test Provider',
      })
    ).toHaveLength(1)

    await user.click(
      screen.getByRole('button', { name: 'Continue with Test Provider' })
    )
    expect(handleLogin).toHaveBeenCalledOnce()
  })
})
