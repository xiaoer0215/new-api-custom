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

import type { ModelBatchPreview } from '../../model-maintenance-api'
import { ModelBatchDialog } from '../dialogs/model-batch-dialog'

const clients: QueryClient[] = []
const inventory = {
  revision: 'a'.repeat(64),
  channels: [
    {
      id: 1,
      name: 'Primary',
      type: 1,
      status: 1,
      group: 'default',
      tag: null,
      models: 'alias,keep',
    },
    {
      id: 2,
      name: 'Target',
      type: 14,
      status: 1,
      group: 'vip',
      tag: null,
      models: 'claude',
    },
  ],
}
const preview: ModelBatchPreview = {
  revision: 'b'.repeat(64),
  mode: 'add',
  models: ['alias'],
  source_channel_ids: [],
  target_channel_ids: [2],
  release_blocks: false,
  changes: [
    {
      channel_id: 2,
      name: 'Target',
      type: 14,
      status: 1,
      groups: ['vip'],
      before_count: 1,
      after_count: 2,
      added: ['alias'],
      removed: [],
      mapping_adds: {},
      clear_test_model: false,
      routing_added: 1,
    },
  ],
  routes: [{ model: 'alias', group: 'vip', before: 0, after: 1 }],
  conflicts: [],
  blocked_models: ['alias'],
  added_entries: 1,
  removed_entries: 0,
  routing_added: 1,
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
function renderBatch(
  options: {
    preview?: ModelBatchPreview
    failPreview?: boolean
    failApply?: boolean
  } = {}
) {
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: { success: true, data: url.endsWith('/blocks') ? [] : inventory },
  }))
  const post = vi.spyOn(api, 'post').mockImplementation(async (url) => {
    if (url.endsWith('/preview') && options.failPreview) {
      throw new Error('Preview unavailable')
    }
    if (url.endsWith('/apply') && options.failApply) {
      throw {
        response: {
          status: 409,
          data: { code: 'CHANNEL_MODEL_INVENTORY_CHANGED' },
        },
      }
    }
    return { data: { success: true, data: options.preview || preview } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  render(
    <QueryClientProvider client={client}>
      <ModelBatchDialog onClose={vi.fn()} initialModels={['alias']} />
    </QueryClientProvider>
  )
  return post
}
test('add-back reviews exact changes and submits the preview revision only after confirmation', async () => {
  const user = userEvent.setup()
  const post = renderBatch()
  expect(screen.getByRole('button', { name: 'Preview changes' })).toBeDisabled()
  await user.click(
    await screen.findByRole('checkbox', { name: 'Target channels: #2 Target' })
  )
  await user.click(screen.getByRole('button', { name: 'Preview changes' }))
  let dialog = within(await screen.findByRole('alertdialog'))
  expect(dialog.getByText('Sync blocks will remain: alias')).toBeVisible()
  expect(
    dialog.getByRole('list', { name: 'Affected channels' })
  ).toHaveTextContent('Target')
  await user.click(dialog.getByRole('button', { name: 'Cancel' }))
  expect(
    post.mock.calls.filter(([url]) => url.endsWith('/apply'))
  ).toHaveLength(0)
  await user.click(screen.getByRole('button', { name: 'Preview changes' }))
  dialog = within(await screen.findByRole('alertdialog'))
  await user.click(dialog.getByRole('button', { name: 'Apply changes' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/channel/models/batch/apply',
      {
        mode: 'add',
        models: ['alias'],
        source_channel_ids: [],
        target_channel_ids: [2],
        release_blocks: false,
        revision: preview.revision,
        allow_route_loss: false,
      },
      expect.anything()
    )
  )
  await waitFor(() =>
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  )
})
test('migration excludes overlapping channels and requires explicit consent for lost group routing', async () => {
  const user = userEvent.setup()
  const post = renderBatch({
    preview: {
      ...preview,
      mode: 'move',
      source_channel_ids: [1],
      routes: [{ model: 'alias', group: 'default', before: 1, after: 0 }],
      removed_entries: 1,
    },
  })
  await screen.findByRole('checkbox', { name: 'Target channels: #2 Target' })
  await user.click(screen.getByRole('combobox', { name: 'Operation' }))
  await user.click(
    screen.getByRole('option', { name: 'Move from source to target channels' })
  )
  await user.click(
    screen.getByRole('checkbox', { name: 'Source channels: #1 Primary' })
  )
  expect(
    screen.getByRole('checkbox', { name: 'Target channels: #1 Primary' })
  ).toHaveAttribute('aria-disabled', 'true')
  await user.click(
    screen.getByRole('checkbox', { name: 'Target channels: #2 Target' })
  )
  await user.click(screen.getByRole('button', { name: 'Preview changes' }))
  const dialog = within(await screen.findByRole('alertdialog'))
  expect(dialog.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
  await user.click(
    dialog.getByRole('checkbox', {
      name: 'I accept that the listed model-group routes will have no enabled channel.',
    })
  )
  await user.click(dialog.getByRole('button', { name: 'Apply changes' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/channel/models/batch/apply',
      expect.objectContaining({
        mode: 'move',
        source_channel_ids: [1],
        target_channel_ids: [2],
        allow_route_loss: true,
      }),
      expect.anything()
    )
  )
})
test('mapping conflicts prevent applying and expose the affected model and channel', async () => {
  const user = userEvent.setup()
  const post = renderBatch({
    preview: {
      ...preview,
      conflicts: [
        { channel_id: 2, model: 'alias', kind: 'target_mapping_conflict' },
      ],
    },
  })
  await user.click(
    await screen.findByRole('checkbox', { name: 'Target channels: #2 Target' })
  )
  await user.click(screen.getByRole('button', { name: 'Preview changes' }))
  const dialog = within(await screen.findByRole('alertdialog'))
  expect(dialog.getByRole('alert')).toHaveTextContent('#2 alias')
  expect(dialog.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
  expect(
    post.mock.calls.filter(([url]) => url.endsWith('/apply'))
  ).toHaveLength(0)
})
test('failed preview never opens apply confirmation', async () => {
  const user = userEvent.setup()
  const post = renderBatch({ failPreview: true })
  await user.click(
    await screen.findByRole('checkbox', { name: 'Target channels: #2 Target' })
  )
  await user.click(screen.getByRole('button', { name: 'Preview changes' }))
  expect(await screen.findByText('Preview unavailable')).toBeVisible()
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Preview changes' })
    ).toBeEnabled()
  )
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(
    post.mock.calls.filter(([url]) => url.endsWith('/apply'))
  ).toHaveLength(0)
})
test('apply conflict remains visible in confirmation and preserves model selection', async () => {
  const user = userEvent.setup()
  renderBatch({ failApply: true })
  await user.click(
    await screen.findByRole('checkbox', { name: 'Target channels: #2 Target' })
  )
  await user.click(screen.getByRole('button', { name: 'Preview changes' }))
  const dialog = within(await screen.findByRole('alertdialog'))
  await user.click(dialog.getByRole('button', { name: 'Apply changes' }))
  expect(
    await dialog.findByText(
      'Channels changed. Refresh the model list and review again.'
    )
  ).toBeVisible()
  expect(
    screen.getByLabelText('Model names, one per line or comma-separated')
  ).toHaveValue('alias')
})
test('read-only users can preview but cannot apply configuration changes', async () => {
  useAuthStore.getState().auth.setUser({
    id: 2,
    username: 'reader',
    role: 10,
    permissions: {
      admin_permissions: { channel: { read: true, write: false } },
    },
  })
  const user = userEvent.setup()
  const post = renderBatch()
  await user.click(
    await screen.findByRole('checkbox', { name: 'Target channels: #2 Target' })
  )
  await user.click(screen.getByRole('button', { name: 'Preview changes' }))
  const dialog = within(await screen.findByRole('alertdialog'))
  expect(dialog.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
  expect(
    post.mock.calls.filter(([url]) => url.endsWith('/apply'))
  ).toHaveLength(0)
})
test('Chinese language translates batch controls and channel lists scroll independently', async () => {
  i18next.addResourceBundle('zh', 'translation', zh.translation)
  await i18next.changeLanguage('zh')
  renderBatch()
  expect(
    screen.getByRole('dialog', {
      name: i18next.t('Bulk add-back and migration'),
    })
  ).toBeVisible()
  expect(
    await screen.findByRole('list', { name: i18next.t('Target channels') })
  ).toHaveClass('overflow-y-auto')
})
