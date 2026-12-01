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

import type {
  ChannelModelBlock,
  ChannelModelOperation,
  ChannelModelOverview,
} from '../../api'
import { ModelMaintenanceDialog } from '../dialogs/model-maintenance-dialog'

const clients: QueryClient[] = []
const getAnimationsDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  'getAnimations'
)
const block: ChannelModelBlock = {
  id: 'b'.repeat(64),
  model: 'retired-model',
  actor_id: 7,
  created_at: 1793000000,
  operation_id: 8,
}
const operation: ChannelModelOperation = {
  id: 8,
  actor_id: 7,
  created_at: 1793000000,
  block_sync: true,
  restored_at: 0,
  restored_by: 0,
  models: ['retired-model'],
  channels: [{ channel_id: 1, name: 'Primary', removed: ['retired-model'] }],
}
const overview: ChannelModelOverview = {
  channels: 2,
  models: 1,
  blocked: 1,
  checked_at: 1793000000,
  issues: [
    {
      kind: 'no_route',
      model: 'retired-model',
      group: 'vip',
      channels: [{ id: 1, name: 'Primary', type: 1 }],
    },
  ],
}

beforeEach(() => {
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: vi.fn(() => []),
  })
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'test-admin', role: 100 })
})
afterEach(async () => {
  cleanup()
  if (getAnimationsDescriptor) {
    Object.defineProperty(
      Element.prototype,
      'getAnimations',
      getAnimationsDescriptor
    )
  } else {
    Reflect.deleteProperty(Element.prototype, 'getAnimations')
  }
  clients.splice(0).forEach((client) => client.clear())
  vi.restoreAllMocks()
  useAuthStore.getState().auth.setUser(null)
  await i18next.changeLanguage('en')
  i18next.removeResourceBundle('zh', 'translation')
})

function renderMaintenance(
  options: {
    blocks?: ChannelModelBlock[]
    history?: ChannelModelOperation[]
    overview?: ChannelModelOverview
  } = {}
) {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url.endsWith('/overview')) {
      return { data: { success: true, data: options.overview || overview } }
    }
    if (url.endsWith('/blocks')) {
      return { data: { success: true, data: options.blocks || [block] } }
    }
    const items = options.history || [operation]
    return { data: { success: true, data: { items, total: items.length } } }
  })
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: { restored_models: 1, channel_ids: [1], skipped_channel_ids: [] },
    },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  render(
    <QueryClientProvider client={client}>
      <ModelMaintenanceDialog onClose={vi.fn()} />
    </QueryClientProvider>
  )
  return { get, post }
}

test('overview shows routing issues and matching channel details in a scrollable panel', async () => {
  const user = userEvent.setup()
  renderMaintenance()
  expect(await screen.findByText('retired-model')).toBeVisible()
  const panel = screen.getByRole('tabpanel', { name: 'Maintenance overview' })
  expect(panel).toHaveClass('overflow-y-auto', 'min-h-0')
  expect(
    within(panel).getByText('No enabled route for model and group')
  ).toBeVisible()
  await user.click(within(panel).getByText('1 channels'))
  expect(within(panel).getByText(/#1 Primary/)).toBeVisible()
  await user.type(
    screen.getByRole('textbox', { name: 'Search maintenance records' }),
    'missing-model'
  )
  expect(screen.getByText('No matching issues')).toBeVisible()
})

test('model tools switch inside one dialog without opening child dialogs', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url.endsWith('/overview')) {
      return { data: { success: true, data: overview } }
    }
    if (url.endsWith('/blocks')) {
      return { data: { success: true, data: [block] } }
    }
    if (url.endsWith('/model_inventory')) {
      return {
        data: {
          success: true,
          data: { revision: 'test', channels: [] },
        },
      }
    }
    if (url.endsWith('/models/review/targets')) {
      return {
        data: {
          success: true,
          data: { targets: [], skipped_channels: 0 },
        },
      }
    }
    if (url.endsWith('/models/queue')) {
      return {
        data: {
          success: true,
          data: { items: [], pending: 0, ignored: 0 },
        },
      }
    }
    if (url.endsWith('/history')) {
      return {
        data: {
          success: true,
          data: { items: [], total: 0 },
        },
      }
    }
    return { data: { success: true, data: [] } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  clients.push(client)
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <ModelMaintenanceDialog onClose={vi.fn()} />
    </QueryClientProvider>
  )

  await user.click(screen.getByRole('tab', { name: 'Model publishing preset' }))

  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(screen.getByText('Channel models and target groups')).toBeVisible()
  expect(get).toHaveBeenCalledWith(
    '/api/channel/model_inventory',
    expect.anything()
  )

  await user.click(screen.getByRole('tab', { name: 'Batch model test' }))
  expect(screen.getByText('Batch test enabled channel models')).toBeVisible()
  expect(screen.getAllByRole('dialog')).toHaveLength(1)

  await user.click(screen.getByRole('tab', { name: 'Model issue queue' }))
  expect(
    screen.getByRole('heading', { name: 'Model issue queue' })
  ).toBeVisible()
  expect(screen.getAllByRole('dialog')).toHaveLength(1)

  await user.click(
    screen.getByRole('tab', { name: 'Bulk add-back and migration' })
  )
  expect(
    screen.getByText(/Choose exact model names and target channels/)
  ).toBeVisible()
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
})

test('releasing a block requires confirmation and never invokes model restoration', async () => {
  const user = userEvent.setup()
  const { post } = renderMaintenance()
  await user.click(screen.getByRole('tab', { name: 'Offlining list' }))
  await user.click(await screen.findByRole('button', { name: 'Release block' }))
  expect(screen.getByRole('alertdialog')).toHaveTextContent(
    'Existing channel model lists will not change.'
  )
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Cancel',
    })
  )
  expect(post).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Release block' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Release block',
    })
  )
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/channel/models/blocks/release',
      { id: block.id, operation_id: 8 },
      expect.anything()
    )
  )
  expect(post).toHaveBeenCalledTimes(1)
})

test('history can batch test removed channel-model pairs', async () => {
  const user = userEvent.setup()
  const { get } = renderMaintenance({
    history: [{ ...operation, block_sync: false }],
  })
  await user.click(screen.getByRole('tab', { name: 'Removal history' }))
  await user.click(
    await screen.findByRole('button', { name: 'Batch test models' })
  )

  expect(screen.getByText('Batch test enabled channel models')).toBeVisible()
  expect(screen.getAllByText('retired-model').length).toBeGreaterThan(0)
  expect(get).not.toHaveBeenCalledWith(
    '/api/channel/models/review/targets',
    expect.anything()
  )
})

test('history can permanently block future sync after confirmation', async () => {
  const user = userEvent.setup()
  const { post } = renderMaintenance({
    history: [{ ...operation, block_sync: false }],
  })
  await user.click(screen.getByRole('tab', { name: 'Removal history' }))
  await user.click(
    await screen.findByRole('button', { name: 'Permanently block sync' })
  )
  expect(screen.getByRole('alertdialog')).toHaveTextContent(
    'future upstream sync will not add them back'
  )
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Permanently block sync',
    })
  )
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/channel/models/history/8/block',
      {},
      expect.anything()
    )
  )
})

test('history restoration shows exact removed models and channels and reports a conflict inside the confirmation', async () => {
  const user = userEvent.setup()
  const { post } = renderMaintenance()
  post.mockRejectedValueOnce({
    response: { status: 409, data: { code: 'CHANNEL_MODEL_RESTORE_BLOCKED' } },
  })
  await user.click(screen.getByRole('tab', { name: 'Removal history' }))
  await user.click(await screen.findByText('View removed models and channels'))
  expect(screen.getByText('#1 Primary: retired-model')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Undo removal' }))
  const dialog = within(screen.getByRole('alertdialog'))
  expect(dialog.getByText('retired-model')).toBeVisible()
  await user.click(dialog.getByRole('button', { name: 'Confirm restore' }))
  expect(
    await dialog.findByText(
      'A later offlining operation still blocks these models. Resolve its block first.'
    )
  ).toBeVisible()
  expect(post).toHaveBeenCalledWith(
    '/api/channel/models/history/8/restore',
    {},
    expect.anything()
  )
  expect(post).toHaveBeenCalledTimes(1)
})

test('restored records disable undo and read-only users cannot release sync blocks', async () => {
  useAuthStore.getState().auth.setUser({
    id: 2,
    username: 'reader',
    role: 10,
    permissions: {
      admin_permissions: { channel: { read: true, write: false } },
    },
  })
  const user = userEvent.setup()
  const { post } = renderMaintenance({
    history: [{ ...operation, restored_at: 1793000300, restored_by: 9 }],
  })
  await user.click(screen.getByRole('tab', { name: 'Offlining list' }))
  expect(
    await screen.findByRole('button', { name: 'Release block' })
  ).toBeDisabled()
  await user.click(screen.getByRole('tab', { name: 'Removal history' }))
  expect(await screen.findByRole('button', { name: 'Restored' })).toBeDisabled()
  expect(post).not.toHaveBeenCalled()
})

test('blocks paginate and switching tabs resets filters and page', async () => {
  const user = userEvent.setup()
  renderMaintenance({
    blocks: Array.from({ length: 51 }, (_, i) => ({
      ...block,
      id: String(i),
      model: `blocked-${i}`,
    })),
  })
  await user.click(screen.getByRole('tab', { name: 'Offlining list' }))
  await screen.findByText('blocked-0')
  expect(screen.queryByText('blocked-50')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('blocked-50')).toBeVisible()
  await user.click(screen.getByRole('tab', { name: 'Maintenance overview' }))
  expect(await screen.findByText('Page 1 of 1')).toBeVisible()
})

test('Chinese interface translates all three maintenance tabs and empty history', async () => {
  i18next.addResourceBundle('zh', 'translation', zh.translation)
  await i18next.changeLanguage('zh')
  const user = userEvent.setup()
  renderMaintenance({ history: [] })
  expect(screen.getByRole('dialog', { name: '模型维护' })).toBeVisible()
  expect(screen.getByRole('tab', { name: '维护总览' })).toBeVisible()
  expect(screen.getByRole('tab', { name: '下架名单' })).toBeVisible()
  await user.click(screen.getByRole('tab', { name: '下架历史' }))
  expect(await screen.findByText('暂无下架记录')).toBeVisible()
})

test('a loading error shows the server error and can be retried without modifying channels', async () => {
  const { get, post } = renderMaintenance()
  await screen.findByText('retired-model')
  get.mockRejectedValueOnce(new Error('Maintenance unavailable'))
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(post).not.toHaveBeenCalled()
})
