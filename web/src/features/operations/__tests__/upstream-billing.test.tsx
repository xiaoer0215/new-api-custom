import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { upstreamAction, type UpstreamAccount } from '../upstream-data'
import { UpstreamManagement } from '../upstream-management'

vi.mock('../upstream-data', () => ({
  sitesPath: '/api/channel/upstream-sites',
  asSiteAccount: (site: Partial<UpstreamAccount>) => site,
  monitorPath: '/api/channel/upstream-monitor',
  upstreamAction: vi.fn(),
}))
vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@tanstack/react-router', () => ({ Link: 'a' }))

it('adds a site without a channel or a login', async () => {
  const i18n = createInstance()
  await i18n.init({ lng: 'en', resources: {} })
  const client = new QueryClient()
  vi.mocked(api.post).mockResolvedValue({
    data: {
      success: true,
      data: {
        id: -1,
        kind: 'newapi',
        name: 'example.org',
        origin: 'https://example.org',
      },
    },
  })
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <UpstreamManagement accounts={[]} enabled tab='channels' />
      </QueryClientProvider>
    </I18nextProvider>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Add upstream' }))
  fireEvent.change(await screen.findByLabelText('Site URL'), {
    target: { value: 'example.org/' },
  })
  fireEvent.change(
    within(screen.getByRole('dialog')).getByRole('combobox', {
      name: 'Platform',
    }),
    { target: { value: 'newapi' } }
  )
  const verify = screen.getByRole('switch', {
    name: 'Turnstile required at login',
  })
  const sync = screen.getByRole('switch', { name: 'Auto-sync announcements' })
  expect(verify).not.toBeChecked()
  expect(sync).toBeChecked()
  fireEvent.click(verify)
  expect(screen.getByLabelText('Turnstile token')).toBeRequired()
  fireEvent.click(sync)
  fireEvent.change(screen.getByLabelText('Tags (comma-separated)'), {
    target: { value: 'main,backup' },
  })
  fireEvent.change(screen.getByLabelText('Notes'), {
    target: { value: 'billing' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save site only' }))
  expect(api.post).toHaveBeenCalledWith(
    '/api/channel/upstream-sites',
    {
      kind: 'newapi',
      name: '',
      origin: 'https://example.org',
      preferences: {
        turnstile: true,
        sync_announcements: false,
        tags: 'main,backup',
        notes: 'billing',
      },
    },
    expect.anything()
  )
})

it('opens the New API wallet and uses the connected member for site keys', async () => {
  const i18n = createInstance()
  await i18n.init({ lng: 'en', resources: {} })
  const client = new QueryClient()
  const accounts: UpstreamAccount[] = [1, 2].map((id) => ({
    id,
    name: String(id),
    kind: 'newapi',
    origin: 'https://example.org',
    remark: '',
    read_at: 0,
    amount: null,
    rate: null,
    unlimited: false,
    windows: 0,
    unit: 'USD',
    status: 'pending',
  }))
  vi.mocked(upstreamAction).mockImplementation(async (id, op) => {
    if (op === 'connection') return { connected: id === 2 }
    if (op === 'keys' && id === 2) return { items: [], total: 3 }
    throw new Error('Unexpected account or action')
  })
  const view = (tab: string) => (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <UpstreamManagement accounts={accounts} enabled tab={tab} />
      </QueryClientProvider>
    </I18nextProvider>
  )
  const { rerender } = render(view('keys'))
  expect(await screen.findByText('API Keys · 3')).toBeVisible()
  rerender(view('billing'))
  const wallet = await screen.findByRole('link', { name: 'Recharge' })
  expect(wallet).toHaveAttribute('href', 'https://example.org/console/topup')
  expect(wallet).toHaveAttribute('target', '_blank')
})

it('waits for the selected upstream account to connect before loading billing', async () => {
  const i18n = createInstance()
  await i18n.init({ lng: 'en', resources: {} })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const site: UpstreamAccount = {
    id: 14,
    name: 'Fixture',
    kind: 'sub2api',
    origin: 'https://example.org',
    remark: '',
    read_at: 0,
    amount: null,
    rate: null,
    unlimited: false,
    windows: 0,
    unit: 'USD',
    status: 'pending',
  }
  const ops: string[] = []
  vi.mocked(upstreamAction).mockImplementation(async (id, op) => {
    expect(id).toBe(site.id)
    ops.push(op)
    if (op === 'connection') return { connected: false }
    if (op === 'connect') return null
    if (op === 'methods') return { methods: [{ type: 'card', name: 'Card' }] }
    throw new Error(`Unexpected operation: ${op}`)
  })
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <UpstreamManagement accounts={[site]} enabled tab='billing' />
      </QueryClientProvider>
    </I18nextProvider>
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Credentials' }))
  expect(ops).toEqual(['connection'])
  fireEvent.change(screen.getByLabelText('Email'), {
    target: { value: 'fixture@example.org' },
  })
  fireEvent.change(screen.getByLabelText('Password', { selector: 'input' }), {
    target: { value: 'fixture' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save and log in' }))
  expect(
    await screen.findByRole('option', { name: 'Card' })
  ).toBeInTheDocument()
  expect(ops).toEqual(['connection', 'connect', 'methods'])
})

it('shows public group ratios when the connected account cannot read groups', async () => {
  const i18n = createInstance()
  await i18n.init({ lng: 'en', resources: {} })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  vi.mocked(upstreamAction).mockImplementation(async (_, op) => {
    if (op === 'connection') return { connected: true }
    throw new Error('upstream session expired')
  })
  vi.mocked(api.get).mockResolvedValue({
    data: {
      success: true,
      data: [{ id: 0, name: 'public-group', ratio: 1.25 }],
    },
  })
  const site: UpstreamAccount = {
    id: 14,
    name: 'Fixture',
    kind: 'newapi',
    origin: 'https://example.org',
    remark: '',
    read_at: 0,
    amount: null,
    rate: null,
    unlimited: false,
    windows: 0,
    unit: 'USD',
    status: 'pending',
  }
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <UpstreamManagement accounts={[site]} enabled tab='groups' />
      </QueryClientProvider>
    </I18nextProvider>
  )
  fireEvent.click(await screen.findByRole('button', { name: 'View' }))
  expect(await screen.findByText('×1.25')).toBeVisible()
  expect(screen.getByText('public-group')).toBeVisible()
  expect(screen.queryByRole('alert')).toBeNull()
  client.clear()
})
