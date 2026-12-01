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

import type { ModelQueueItem } from '../../model-maintenance-api'
import { ModelIssueQueueDialog } from '../dialogs/model-issue-queue-dialog'

const clients: QueryClient[] = []
const item: ModelQueueItem = {
  id: 'a'.repeat(64),
  model: 'orphan-model',
  group: 'vip',
  kind: 'no_route',
  severity: 'high',
  channels: [{ id: 1, name: 'Primary', type: 1 }],
  review: {
    id: 'a'.repeat(64),
    status: 'pending',
    note: '',
    actor_id: 0,
    updated_at: 0,
  },
}
beforeEach(() =>
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'test-admin', role: 100 })
)
afterEach(async () => {
  cleanup()
  clients.splice(0).forEach((client) => client.clear())
  useAuthStore.getState().auth.setUser(null)
  vi.restoreAllMocks()
  await i18next.changeLanguage('en')
  i18next.removeResourceBundle('zh', 'translation')
})
function renderQueue(items: ModelQueueItem[] = [item]) {
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        items,
        pending: items.filter((record) => record.review.status === 'pending')
          .length,
        ignored: items.filter((record) => record.review.status === 'ignored')
          .length,
        checked_at: 1793000000,
      },
    },
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: { count: 1 } } })
  const onOpenBatch = vi.fn()
  const onEditChannel = vi.fn().mockResolvedValue(undefined)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  render(
    <QueryClientProvider client={client}>
      <ModelIssueQueueDialog
        onClose={vi.fn()}
        onOpenBatch={onOpenBatch}
        onEditChannel={onEditChannel}
      />
    </QueryClientProvider>
  )
  return { get, post, onOpenBatch, onEditChannel }
}
test('ignoring issues requires confirmation and stores only review status and note', async () => {
  const user = userEvent.setup()
  const { post } = renderQueue()
  await user.click(
    await screen.findByRole('checkbox', { name: /orphan-model/ })
  )
  await user.click(
    screen.getByRole('button', { name: 'Ignore selected issues' })
  )
  let dialog = within(screen.getByRole('alertdialog'))
  await user.click(dialog.getByRole('button', { name: 'Cancel' }))
  expect(post).not.toHaveBeenCalled()
  await user.click(
    screen.getByRole('button', { name: 'Ignore selected issues' })
  )
  dialog = within(screen.getByRole('alertdialog'))
  await user.type(dialog.getByLabelText('Review note'), 'Planned retirement')
  await user.click(dialog.getByRole('button', { name: 'Confirm' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/channel/models/queue/review',
      { ids: [item.id], status: 'ignored', note: 'Planned retirement' },
      expect.anything()
    )
  )
})
test('ignored issues can return to pending using the status filter', async () => {
  const user = userEvent.setup()
  const { post } = renderQueue([
    {
      ...item,
      review: { ...item.review, status: 'ignored', note: 'Investigate later' },
    },
  ])
  expect(await screen.findByText('No matching issues')).toBeVisible()
  await user.click(screen.getByRole('combobox', { name: 'Review status' }))
  await user.click(screen.getByRole('option', { name: 'Ignored' }))
  await user.click(screen.getByRole('checkbox', { name: /orphan-model/ }))
  await user.click(screen.getByRole('button', { name: 'Return to pending' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Confirm',
    })
  )
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/channel/models/queue/review',
      expect.objectContaining({ ids: [item.id], status: 'pending' }),
      expect.anything()
    )
  )
})
test('selected issues open batch maintenance with exact model names and allow opening their channel', async () => {
  const user = userEvent.setup()
  const { post, onOpenBatch, onEditChannel } = renderQueue()
  await user.click(
    await screen.findByRole('checkbox', { name: /orphan-model/ })
  )
  await user.click(
    screen.getByRole('button', { name: 'Add back or migrate selected models' })
  )
  expect(onOpenBatch).toHaveBeenCalledWith(['orphan-model'])
  await user.click(screen.getByText('1 channels'))
  await user.click(screen.getByRole('button', { name: 'Edit channel' }))
  await waitFor(() => expect(onEditChannel).toHaveBeenCalledWith(1))
  expect(post).not.toHaveBeenCalled()
})
test('queue paginates and searches model or channel without losing scroll access', async () => {
  const user = userEvent.setup()
  renderQueue(
    Array.from({ length: 51 }, (_, index) => ({
      ...item,
      id: String(index),
      model: `issue-${index}`,
    }))
  )
  await screen.findByText('issue-0')
  expect(screen.getByLabelText('Model issue records')).toHaveClass(
    'overflow-y-auto',
    'min-h-0'
  )
  expect(screen.queryByText('issue-50')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('issue-50')).toBeVisible()
  await user.type(
    screen.getByRole('textbox', { name: 'Search maintenance records' }),
    'issue-50'
  )
  expect(screen.getByText('Page 1 of 1')).toBeVisible()
  expect(screen.getAllByRole('checkbox')).toHaveLength(1)
})
test('read-only users can inspect issues but cannot review or change channels', async () => {
  useAuthStore.getState().auth.setUser({
    id: 2,
    username: 'reader',
    role: 10,
    permissions: {
      admin_permissions: { channel: { read: true, write: false } },
    },
  })
  const { post } = renderQueue()
  expect(
    await screen.findByRole('checkbox', { name: /orphan-model/ })
  ).toHaveAttribute('aria-disabled', 'true')
  expect(
    screen.getByRole('button', { name: 'Select filtered issues' })
  ).toBeDisabled()
  expect(
    screen.getByRole('button', { name: 'Ignore selected issues' })
  ).toBeDisabled()
  expect(post).not.toHaveBeenCalled()
})
test('review failure preserves confirmation and selected issues for correction', async () => {
  const user = userEvent.setup()
  const { post } = renderQueue()
  post.mockRejectedValueOnce({
    response: {
      status: 409,
      data: { code: 'CHANNEL_MODEL_INVENTORY_CHANGED' },
    },
  })
  await user.click(
    await screen.findByRole('checkbox', { name: /orphan-model/ })
  )
  await user.click(
    screen.getByRole('button', { name: 'Ignore selected issues' })
  )
  const dialog = within(screen.getByRole('alertdialog'))
  await user.click(dialog.getByRole('button', { name: 'Confirm' }))
  expect(
    await dialog.findByText(
      'Channels changed. Refresh the model list and review again.'
    )
  ).toBeVisible()
})
test('Chinese empty queue has translated title and disables batch actions', async () => {
  i18next.addResourceBundle('zh', 'translation', zh.translation)
  await i18next.changeLanguage('zh')
  renderQueue([])
  expect(
    screen.getByRole('dialog', { name: i18next.t('Model issue queue') })
  ).toBeVisible()
  expect(await screen.findByText(i18next.t('No matching issues'))).toBeVisible()
  expect(
    screen.getByRole('button', {
      name: i18next.t('Add back or migrate selected models'),
    })
  ).toBeDisabled()
})
test('refresh errors remain visible and do not write review records', async () => {
  const user = userEvent.setup()
  const { get, post } = renderQueue()
  await screen.findByText('orphan-model')
  get.mockRejectedValueOnce(new Error('Queue unavailable'))
  await user.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(post).not.toHaveBeenCalled()
})
