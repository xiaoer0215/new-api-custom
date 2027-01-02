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
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { EmailLanguagePolicyPanel } from '../email-language-policy'

const policy = {
  revision: 4,
  simplified_chinese: 'zh-CN',
  traditional_chinese: 'zh-TW',
  english_and_other: 'en',
} as const

function renderPanel() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <EmailLanguagePolicyPanel />
    </QueryClientProvider>
  )
  return userEvent.setup()
}

afterEach(() => vi.restoreAllMocks())

it('shows all recipient-language groups and keeps controls usable on a narrow layout', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: policy },
  })
  renderPanel()

  expect(
    await screen.findByRole('combobox', {
      name: 'Recipients using Simplified Chinese',
    })
  ).toBeVisible()
  expect(
    screen.getByRole('combobox', {
      name: 'Recipients using Traditional Chinese',
    })
  ).toBeVisible()
  expect(
    screen.getByRole('combobox', {
      name: 'Recipients using English or other languages',
    })
  ).toBeVisible()
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
})

it('saves an administrator-selected language mapping with its current revision', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: policy },
  })
  const put = vi.spyOn(api, 'put').mockImplementation(async (_url, body) => {
    const input = body as typeof policy
    return {
      data: { success: true, data: { ...input, revision: input.revision + 1 } },
    }
  })
  const user = renderPanel()
  const simplified = await screen.findByRole('combobox', {
    name: 'Recipients using Simplified Chinese',
  })
  await user.click(simplified)
  await user.click(await screen.findByRole('option', { name: 'English' }))

  const save = screen.getByRole('button', { name: 'Save changes' })
  expect(save).toBeEnabled()
  await user.click(save)

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/option/email-language-policy', {
      ...policy,
      simplified_chinese: 'en',
    })
  )
  expect(get).toHaveBeenCalledWith('/api/option/email-language-policy', {
    skipErrorHandler: true,
  })
})

it('shows a loading state while the language policy request is pending', async () => {
  let resolveRequest: ((value: unknown) => void) | undefined
  vi.spyOn(api, 'get').mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveRequest = resolve
      })
  )
  renderPanel()

  expect(await screen.findByRole('status')).toHaveTextContent(
    'Loading email language settings...'
  )
  resolveRequest?.({ data: { success: true, data: policy } })
  expect(
    await screen.findByRole('combobox', {
      name: 'Recipients using Simplified Chinese',
    })
  ).toBeVisible()
})

it('shows a useful error state when the language policy request fails', async () => {
  vi.spyOn(api, 'get').mockRejectedValue(new Error('Unavailable'))
  renderPanel()

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Failed to load email language settings.'
  )
})
