import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import type { ChannelModelInventory } from '../../api'
import type { ModelOfflinePreview } from '../../model-maintenance-api'
import { ModelOfflineDialog } from '../dialogs/model-offline-dialog'

const clients: QueryClient[] = []
const fixture: ChannelModelInventory = {
  revision: 'a'.repeat(64),
  channels: [
    {
      id: 1,
      name: 'Primary',
      type: 1,
      status: 1,
      group: 'vip',
      tag: 'main',
      models: 'gpt-old,gpt-old-plus',
    },
    {
      id: 2,
      name: 'Backup',
      type: 14,
      status: 2,
      group: 'default',
      tag: null,
      models: 'gpt-old,claude',
    },
  ],
}

const impact: ModelOfflinePreview = {
  revision: 'b'.repeat(64),
  models: ['gpt-old'],
  changes: fixture.channels.map((channel) => ({
    channel_id: channel.id,
    name: channel.name,
    type: channel.type,
    status: channel.status,
    groups: [channel.group],
    before_count: 2,
    after_count: 1,
    added: [],
    removed: ['gpt-old'],
    clear_test_model: channel.id === 1,
    mapping_adds: {},
    routing_added: 0,
  })),
  routes: [{ model: 'gpt-old', group: 'vip', before: 1, after: 0 }],
  retained_aliases: [
    {
      channel_id: 1,
      channel_name: 'Primary',
      alias: 'gpt-alias',
      target: 'gpt-old',
    },
  ],
  invalid_mapping_channels: [],
  enabled_channels: 1,
  disabled_channels: 1,
  empty_channels: 0,
  cleared_test_models: 1,
  stale_routing_rows: 0,
}

beforeEach(() => {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'test-admin', role: 100 })
})
afterEach(async () => {
  cleanup()
  clients.splice(0).forEach((client) => client.clear())
  useAuthStore.getState().auth.setUser(null)
  vi.restoreAllMocks()
  await i18next.changeLanguage('en')
  i18next.removeResourceBundle('zh', 'translation')
})

function renderInventory(data: ChannelModelInventory = fixture) {
  const get = vi
    .spyOn(api, 'get')
    .mockResolvedValue({ data: { success: true, data } })
  const post = vi.spyOn(api, 'post').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url.endsWith('/preview')
        ? impact
        : { channel_ids: [1, 2], removed_count: 1, empty_channels: 0 },
    },
  }))
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  render(
    <QueryClientProvider client={client}>
      <ModelOfflineDialog onClose={vi.fn()} />
    </QueryClientProvider>
  )
  return { get, post }
}

test('type filtering shows matching models but removal previews and updates all channel types only after confirmation', async () => {
  const user = userEvent.setup()
  const { post } = renderInventory()
  expect(
    await screen.findByRole('checkbox', { name: 'gpt-old' })
  ).not.toBeChecked()
  expect(
    screen.getByRole('button', { name: 'Review removal (0)' })
  ).toBeDisabled()
  await user.click(screen.getByRole('combobox', { name: 'Channel Type' }))
  await user.click(screen.getByRole('option', { name: 'OpenAI' }))
  expect(
    screen.queryByRole('checkbox', { name: 'claude' })
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: 'gpt-old' }))
  await user.click(screen.getByRole('button', { name: 'Review removal (1)' }))
  const preview = within(screen.getByRole('alertdialog'))
  expect(
    await preview.findByRole('list', { name: 'Affected channels' })
  ).toHaveTextContent('Backup')
  expect(
    preview.getByRole('list', { name: 'Affected channels' })
  ).toHaveTextContent('Primary')
  expect(
    post.mock.calls.filter(([url]) => url === '/api/channel/models/offline')
  ).toHaveLength(0)
  await user.click(preview.getByRole('button', { name: 'Cancel' }))
  expect(
    post.mock.calls.filter(([url]) => url === '/api/channel/models/offline')
  ).toHaveLength(0)
  await user.click(screen.getByRole('button', { name: 'Review removal (1)' }))
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Confirm removal' })
    ).toBeEnabled()
  )
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Confirm removal',
    })
  )
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/channel/models/offline',
      {
        models: ['gpt-old'],
        revision: fixture.revision,
        impact_revision: impact.revision,
        block_sync: true,
      },
      expect.objectContaining({ skipBusinessError: true })
    )
  )
  await waitFor(() =>
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  )
})

test('search supports groups and filtered selection never includes hidden models', async () => {
  const user = userEvent.setup()
  const { post } = renderInventory()
  await screen.findByRole('checkbox', { name: 'gpt-old' })
  await user.type(
    screen.getByRole('textbox', { name: 'Search models or channels' }),
    'vip'
  )
  expect(
    screen.queryByRole('checkbox', { name: 'claude' })
  ).not.toBeInTheDocument()
  await user.click(
    screen.getByRole('button', { name: 'Select filtered models' })
  )
  expect(screen.getByRole('checkbox', { name: 'gpt-old' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'gpt-old-plus' })).toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Review removal (2)' }))
  expect(screen.getByRole('alertdialog')).toHaveTextContent(
    '1 channel(s) will have no models left'
  )
  expect(
    post.mock.calls.filter(([url]) => url === '/api/channel/models/offline')
  ).toHaveLength(0)
})

test('sync prevention is enabled by default and can be explicitly disabled for a one-time removal', async () => {
  const user = userEvent.setup()
  const { post } = renderInventory()
  await user.click(await screen.findByRole('checkbox', { name: 'gpt-old' }))
  const protect = screen.getByRole('checkbox', {
    name: 'Prevent sync from adding these models again',
  })
  expect(protect).toBeChecked()
  await user.click(protect)
  expect(
    screen.getByText('Sync may add these models again when this option is off.')
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Review removal (1)' }))
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Confirm removal' })
    ).toBeEnabled()
  )
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Confirm removal',
    })
  )
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/channel/models/offline',
      expect.objectContaining({ block_sync: false }),
      expect.anything()
    )
  )
})

test('a stale preview error retains selection, requires refresh and never silently retries removal', async () => {
  const user = userEvent.setup()
  const { post, get } = renderInventory()
  post.mockImplementation(async (url) => {
    if (url.endsWith('/preview')) {
      return { data: { success: true, data: impact } }
    }
    throw {
      response: {
        status: 409,
        data: { code: 'CHANNEL_MODEL_INVENTORY_CHANGED' },
      },
    }
  })
  await user.click(await screen.findByRole('checkbox', { name: 'gpt-old' }))
  await user.click(screen.getByRole('button', { name: 'Review removal (1)' }))
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Confirm removal' })
    ).toBeEnabled()
  )
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Confirm removal',
    })
  )
  expect(
    await screen.findByText(
      'Channels changed. Refresh the model list and review again.'
    )
  ).toBeVisible()
  expect(screen.getByRole('checkbox', { name: 'gpt-old' })).toBeChecked()
  expect(
    screen.getByRole('button', { name: 'Review removal (1)' })
  ).toBeDisabled()
  expect(
    post.mock.calls.filter(([url]) => url === '/api/channel/models/offline')
  ).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Refresh' }))
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2))
  expect(screen.getByRole('checkbox', { name: 'gpt-old' })).not.toBeChecked()
})

test('read-only channel users can inspect inventory but cannot select models for removal', async () => {
  useAuthStore.getState().auth.setUser({
    id: 2,
    username: 'reader',
    role: 10,
    permissions: {
      admin_permissions: { channel: { read: true, write: false } },
    },
  })
  const { post } = renderInventory()
  expect(
    await screen.findByRole('checkbox', { name: 'gpt-old' })
  ).toHaveAttribute('aria-disabled', 'true')
  expect(
    screen.getByRole('button', { name: 'Select filtered models' })
  ).toBeDisabled()
  expect(post).not.toHaveBeenCalled()
})

test('failed impact preview disables removal and retry shows retained aliases and routing loss', async () => {
  const user = userEvent.setup()
  const { post } = renderInventory()
  post.mockRejectedValueOnce(new Error('Preview unavailable'))
  await user.click(await screen.findByRole('checkbox', { name: 'gpt-old' }))
  await user.click(screen.getByRole('button', { name: 'Review removal (1)' }))
  const dialog = within(screen.getByRole('alertdialog'))
  await dialog.findByRole('button', { name: 'Refresh preview' })
  expect(dialog.getByRole('button', { name: 'Confirm removal' })).toBeDisabled()
  expect(
    post.mock.calls.filter(([url]) => url === '/api/channel/models/offline')
  ).toHaveLength(0)
  await user.click(dialog.getByRole('button', { name: 'Refresh preview' }))
  expect(
    await dialog.findByText(
      '1 model-group routes will lose their last enabled channel.'
    )
  ).toBeVisible()
  await user.click(dialog.getByText('View retained aliases (1)'))
  expect(dialog.getByText('#1 Primary: gpt-alias → gpt-old')).toBeVisible()
  expect(dialog.getByRole('button', { name: 'Confirm removal' })).toBeEnabled()
})

test('the inventory paginates beyond the first fifty models and keeps the list scrollable', async () => {
  const user = userEvent.setup()
  renderInventory({
    ...fixture,
    channels: [
      {
        ...fixture.channels[0],
        models: Array.from(
          { length: 51 },
          (_, index) => `model-${String(index).padStart(2, '0')}`
        ).join(','),
      },
    ],
  })
  await screen.findByRole('checkbox', { name: 'model-00' })
  expect(screen.getAllByRole('checkbox', { name: /^model-/ })).toHaveLength(50)
  expect(screen.getByLabelText('Channel model inventory')).toHaveClass(
    'overflow-y-auto',
    'min-h-0'
  )
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('checkbox', { name: 'model-50' })).toBeVisible()
})

test('an empty inventory shows a clear empty state and disables removal', async () => {
  renderInventory({ revision: 'a'.repeat(64), channels: [] })
  expect(await screen.findByText('No matching models')).toBeVisible()
  expect(
    screen.getByRole('button', { name: 'Review removal (0)' })
  ).toBeDisabled()
})

test('Chinese interface translates the offlining title and destructive confirmation', async () => {
  i18next.addResourceBundle('zh', 'translation', zh.translation)
  await i18next.changeLanguage('zh')
  const user = userEvent.setup()
  renderInventory()
  expect(screen.getByRole('dialog', { name: '模型下架' })).toBeVisible()
  await user.click(await screen.findByRole('checkbox', { name: 'gpt-old' }))
  await user.click(screen.getByRole('button', { name: '预览下架（1）' }))
  expect(
    screen.getByRole('alertdialog', { name: '从全部渠道下架所选模型？' })
  ).toBeVisible()
})
