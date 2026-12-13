import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, expect, it, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import { useAuthStore } from '@/stores/auth-store'

import { ChannelOperations } from '../channel-operations'

const { getChannels, qualityData, api } = vi.hoisted(() => ({
  getChannels: vi.fn(),
  qualityData: vi.fn(),
  api: { get: vi.fn(), put: vi.fn(), post: vi.fn() },
}))

vi.mock('@/lib/api', () => ({ api }))
vi.mock('@/features/channels/api', () => ({
  getChannels,
  getChannelGroups: async () => ({ success: true, data: ['default'] }),
  searchChannels: getChannels,
}))
vi.mock('@/features/channel-monitor/api', () => ({ qualityData }))

const originalAuth = useAuthStore.getState()

afterEach(() => {
  useAuthStore.setState(originalAuth)
  vi.clearAllMocks()
})

async function renderOperations() {
  const i18n = createInstance()
  await i18n.init({
    lng: 'en',
    resources: { en },
    interpolation: { escapeValue: false },
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({
      initialEntries: ['/admin/channel-operations'],
    }),
  })
  useAuthStore.setState({
    auth: {
      ...originalAuth.auth,
      user: { id: 1, role: 100, username: 'admin' },
    },
  })
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterContextProvider router={router}>
          <ChannelOperations />
        </RouterContextProvider>
      </QueryClientProvider>
    </I18nextProvider>
  )
  return queryClient
}

it('shows empty plans and history when older servers return null lists', async () => {
  getChannels.mockResolvedValue({
    success: true,
    data: { items: [], total: 0 },
  })
  api.get.mockImplementation(async (url: string) => ({
    data: {
      success: true,
      data: url.endsWith('chanshui-plans')
        ? { enabled: false, interval_hours: 24, plans: null }
        : {
            counts: { total: 0, passed: 0, degraded: 0, unknown: 0 },
            rows: null,
          },
    },
  }))
  const queryClient = await renderOperations()
  await waitFor(() =>
    expect(screen.getAllByText('No data yet')).toHaveLength(2)
  )
  expect(
    screen.getByRole('spinbutton', { name: 'Test interval (hours)' })
  ).toHaveValue(24)
  queryClient.clear()
})

it('saves a channel configuration independently and submits its selected model and policy on confirmation', async () => {
  getChannels.mockResolvedValue({
    success: true,
    data: {
      items: [
        {
          id: 17,
          name: 'Test channel',
          group: 'default',
          status: 1,
          type: 1,
          models: 'gpt-test,gpt-other',
        },
      ],
      total: 1,
      page: 1,
      page_size: 50,
    },
  })
  qualityData.mockResolvedValue([])
  const config = {
    model: 'gpt-other',
    policy: {
      protocol: 'chat',
      timeout: 45,
      sections: ['fingerprint'],
      stop_condition: {
        match: 'any',
        rules: [{ type: 'fingerprint_mismatch' }],
      },
    },
  }
  const schedule = {
    enabled: false,
    interval_hours: 24,
    plans: [{ channel_id: 17, name: 'Test channel', model: config.model }],
  }
  const history = {
    counts: { total: 0, passed: 0, degraded: 0, unknown: 0 },
    rows: [],
  }
  api.get.mockImplementation(async (url: string) => {
    if (url.endsWith('chanshui-plans')) {
      return { data: { success: true, data: schedule } }
    }
    if (url.endsWith('chanshui-history')) {
      return { data: { success: true, data: history } }
    }
    return { data: { success: true, data: config } }
  })
  api.put.mockResolvedValue({ data: { success: true } })
  api.post.mockResolvedValue({ data: { success: true } })

  const queryClient = await renderOperations()

  expect(await screen.findByRole('combobox', { name: 'Model' })).toHaveValue(
    'gpt-other'
  )
  expect(
    screen.getByRole('option', { name: /Test channel.*Configured/ })
  ).toBeInTheDocument()
  fireEvent.change(screen.getByRole('combobox', { name: 'Group' }), {
    target: { value: 'default' },
  })
  await waitFor(() =>
    expect(getChannels).toHaveBeenCalledWith(
      expect.objectContaining({ group: 'default', p: 1 })
    )
  )
  await screen.findByRole('combobox', { name: 'Model' })
  expect(
    screen.getByRole('spinbutton', { name: 'Audit timeout (seconds)' })
  ).toHaveValue(45)
  fireEvent.click(screen.getByRole('button', { name: 'Save configuration' }))
  await screen.findByText('Saved')
  expect(api.put).toHaveBeenCalledWith(
    '/api/channel/quality/chanshui/17/config',
    config
  )
  expect(api.post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Test fingerprint' }))
  expect(await screen.findByRole('dialog')).toHaveTextContent('chanshui.dev')
  expect(api.post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith('/api/channel/quality/chanshui/17', {
      ...config,
      confirmed: true,
      request_id: expect.any(String),
    })
  )
  fireEvent.change(
    screen.getByRole('spinbutton', { name: 'Test interval (hours)' }),
    { target: { value: '6' } }
  )
  fireEvent.click(
    screen.getByRole('switch', { name: 'Enable scheduled inspection' })
  )
  expect(await screen.findByRole('dialog')).toHaveTextContent('chanshui.dev')
  expect(api.put).not.toHaveBeenCalledWith(
    expect.stringContaining('/schedule'),
    expect.anything()
  )
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() =>
    expect(api.put).toHaveBeenCalledWith(
      '/api/channel/quality/chanshui-plans/schedule',
      { enabled: true, interval_hours: 6, confirmed: true }
    )
  )
  queryClient.clear()
})
