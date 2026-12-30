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
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import type {
  EmailPoolSnapshot,
  EmailRelay,
  EmailPoolConfig,
} from '../email-pool-api'
import { EmailPoolPanel } from '../email-pool-panel'

const channel: EmailRelay = {
  id: 'backup',
  type: 'smtp',
  name: 'Backup',
  enabled: true,
  from: 'relay@example.org',
  host: 'smtp.example.org',
  security: 'starttls',
  port: 587,
  username: 'test',
  has_secret: true,
  priority: 10,
  weight: 2,
  per_minute: 20,
  per_hour: 300,
}

function setup(override: Partial<EmailPoolSnapshot> = {}) {
  const snapshot: EmailPoolSnapshot = {
    config: {
      revision: 7,
      enabled: true,
      channels: [channel],
      strategy: 'failover',
    },
    health: [
      { id: 'backup', success: 3, failed: 1, cooldown_until: 0, limited: true },
    ],
    history: [],
    ...override,
  }
  const get = vi
    .spyOn(api, 'get')
    .mockResolvedValue({ data: { success: true, data: snapshot } })
  const put = vi.spyOn(api, 'put').mockImplementation(async (_url, config) => ({
    data: {
      success: true,
      data: { ...snapshot, config: config as EmailPoolConfig },
    },
  }))
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <EmailPoolPanel configured provider='smtp' />
    </QueryClientProvider>
  )
  return { user: userEvent.setup(), get, put }
}

afterEach(() => vi.restoreAllMocks())

it('explains a missing pool endpoint on an older server without enabling writes', async () => {
  vi.spyOn(api, 'get').mockRejectedValue({
    isAxiosError: true,
    response: { status: 404 },
  })
  const put = vi.spyOn(api, 'put')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <EmailPoolPanel configured provider='smtp' />
    </QueryClientProvider>
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Update the server to manage email channels.'
  )
  expect(
    screen.queryByRole('switch', { name: 'Email channel pool' })
  ).not.toBeInTheDocument()
  expect(put).not.toHaveBeenCalled()
})

it('sends a test only after confirming the selected saved channel and address', async () => {
  const { user } = setup()
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const relay = within(await screen.findByRole('article', { name: 'Backup' }))
  await user.click(relay.getByRole('button', { name: 'Test' }))
  const dialog = within(await screen.findByRole('dialog'))
  expect(post).not.toHaveBeenCalled()
  await user.type(dialog.getByLabelText('Email address'), 'qa@example.org')
  await user.click(dialog.getByRole('button', { name: 'Send email' }))
  await waitFor(() => expect(post).toHaveBeenCalledOnce())
  expect(post).toHaveBeenCalledWith(
    '/api/option/email-pool/test',
    { id: 'backup', revision: 7, email: 'qa@example.org' },
    expect.anything()
  )
})

it('toggles the pool without changing saved relays or primary provider', async () => {
  const { user, get, put } = setup()
  const toggle = await screen.findByRole('switch', {
    name: 'Email channel pool',
  })
  expect(get).toHaveBeenCalledWith('/api/option/email-pool', expect.anything())
  expect(screen.getByText('Rate limited')).toBeVisible()
  expect(screen.getByText('Success 3')).toBeVisible()
  await user.click(toggle)
  await waitFor(() => expect(toggle).not.toBeChecked())
  expect(put).toHaveBeenCalledWith('/api/option/email-pool', {
    revision: 7,
    enabled: false,
    strategy: 'failover',
    channels: [channel],
  })
})

it('applies weighted scheduling without changing the relay limits', async () => {
  const { user, put } = setup()
  await user.click(
    await screen.findByRole('combobox', { name: 'Scheduling strategy' })
  )
  await user.click(
    await screen.findByRole('option', { name: 'Weighted round robin' })
  )
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/option/email-pool', {
      revision: 7,
      enabled: true,
      strategy: 'weighted',
      channels: [channel],
    })
  )
  expect(await screen.findByText('Weight 2')).toBeVisible()
})

it('allows configuring the first relay while the pool is disabled', async () => {
  const { user, put } = setup({
    config: { revision: 0, enabled: false, strategy: 'failover', channels: [] },
  })
  await user.click(
    await screen.findByRole('button', { name: 'Add email channel' })
  )
  const dialog = within(await screen.findByRole('dialog'))
  await user.type(dialog.getByLabelText('Channel name'), 'Edge')
  await user.type(dialog.getByLabelText('SMTP Host'), 'smtp.example.org')
  await user.type(
    dialog.getByLabelText('Sender email address'),
    'edge@example.org'
  )
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  expect(put.mock.calls[0][1]).toMatchObject({
    enabled: false,
    channels: [
      {
        type: 'smtp',
        host: 'smtp.example.org',
        port: 587,
        security: 'starttls',
        per_minute: 30,
        per_hour: 300,
      },
    ],
  })
})

it('keeps an existing SMTP credential on a label change but requires a replacement for a changed host', async () => {
  const { user, put } = setup()
  await user.click(await screen.findByRole('button', { name: /^Edit/ }))
  const dialog = within(await screen.findByRole('dialog'))
  const host = dialog.getByLabelText('SMTP Host')
  const token = dialog.getByLabelText('Password / Access Token')
  expect(token).toHaveValue('')
  await user.type(host, '.other')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  expect(
    await dialog.findByText('Enter a credential for this connection.')
  ).toBeVisible()
  expect(put).not.toHaveBeenCalled()
  await user.clear(host)
  await user.type(host, 'smtp.example.org')
  await user.type(dialog.getByLabelText('Channel name'), ' #2')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  const config = put.mock.calls[0][1] as EmailPoolConfig
  expect(config.channels[0]).toMatchObject({ id: 'backup', name: 'Backup #2' })
  expect(config.channels[0]).not.toHaveProperty('secret')
})

it('adds a Cloudflare channel at priority zero without sending hidden SMTP fields', async () => {
  const { user, put } = setup()
  await user.click(
    await screen.findByRole('button', { name: 'Add email channel' })
  )
  const dialog = within(await screen.findByRole('dialog'))
  await user.click(
    dialog.getByRole('radio', { name: 'Cloudflare Email Service' })
  )
  expect(dialog.queryByLabelText('SMTP Host')).not.toBeInTheDocument()
  await user.type(dialog.getByLabelText('Channel name'), 'Cloud')
  await user.type(
    dialog.getByLabelText('Sender email address'),
    'mail@example.org'
  )
  await user.type(dialog.getByLabelText('Account ID'), 'a'.repeat(32))
  await user.type(
    dialog.getByLabelText('Cloudflare API token'),
    'test-credential'
  )
  await user.clear(dialog.getByLabelText('Priority'))
  await user.type(dialog.getByLabelText('Priority'), '0')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  const config = put.mock.calls[0][1] as EmailPoolConfig
  expect(config.channels[1]).toMatchObject({
    type: 'cloudflare',
    priority: 0,
    secret: 'test-credential',
    account_id: 'a'.repeat(32),
  })
  expect(config.channels[1]).not.toHaveProperty('host')
  expect(config.channels[1]).not.toHaveProperty('port')
})

it('waits for removal confirmation and keeps a failed write visible for retry', async () => {
  const { user, put } = setup()
  put.mockResolvedValueOnce({
    data: { success: false, message: 'Save failed' },
  })
  await user.click(await screen.findByRole('button', { name: /^Delete/ }))
  expect(put).not.toHaveBeenCalled()
  const dialog = within(await screen.findByRole('alertdialog'))
  await user.click(dialog.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(put).toHaveBeenCalledOnce())
  expect(dialog.getByRole('button', { name: 'Delete' })).toBeEnabled()
  await user.click(dialog.getByRole('button', { name: 'Delete' }))
  await waitFor(() =>
    expect(
      screen.queryByRole('article', { name: 'Backup' })
    ).not.toBeInTheDocument()
  )
})

it('reports uncertain delivery separately from a rejection and closes history with Escape', async () => {
  const { user } = setup({
    history: [
      { id: 'backup', at: 1778888888, kind: 'auth', outcome: 'unknown' },
    ],
  })
  await user.click(
    await screen.findByRole('button', { name: 'Delivery history' })
  )
  expect(await screen.findByText('Acceptance unknown')).toBeVisible()
  await user.keyboard('{Escape}')
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
})
