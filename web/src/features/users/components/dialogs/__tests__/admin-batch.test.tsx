import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { AdminBatchDialog } from '../admin-batch-dialog'

it('previews explicit zero limits and retries only failed users with the same checks', async () => {
  const interaction = userEvent.setup()
  const item = {
    target_id: 7,
    user_id: 7,
    username: 'Alice',
    revision: 'r1',
    before: { concurrency_limit: 2 },
  }
  const other = {
    target_id: 9,
    user_id: 9,
    username: 'Bob',
    revision: 'r2',
    before: { concurrency_limit: 5 },
  }
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValueOnce({
      data: { success: true, data: { batch_id: 'b1', items: [item, other] } },
    })
    .mockResolvedValueOnce({
      data: {
        success: true,
        data: { batch_id: 'b1', items: [item, { ...other, error: 'failed' }] },
      },
    })
    .mockResolvedValueOnce({
      data: { success: true, data: { batch_id: 'b1', items: [other] } },
    })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AdminBatchDialog mode='limits' ids={[7, 9]} onClose={vi.fn()} />
    </QueryClientProvider>
  )
  const preview = await screen.findByRole('button', { name: 'Preview' })
  expect(preview).toBeDisabled()
  await interaction.type(
    screen.getByRole('spinbutton', { name: 'Concurrent requests' }),
    '0'
  )
  await waitFor(() => expect(preview).toBeEnabled())
  await interaction.click(preview)
  const apply = await screen.findByRole('button', {
    name: /Apply selected changes/,
  })
  expect(post).toHaveBeenCalledTimes(1)
  expect(post).toHaveBeenCalledWith('/api/user/batch-limits', {
    ids: [7, 9],
    action: 'limits',
    limits: { concurrency_limit: 0 },
    preview: true,
  })
  expect(screen.getByText('Concurrent requests · 2 → Unlimited')).toBeVisible()
  await interaction.click(apply)
  const retry = await screen.findByRole('button', { name: /Retry failed only/ })
  expect(post).toHaveBeenLastCalledWith('/api/user/batch-limits', {
    ids: [7, 9],
    action: 'limits',
    limits: { concurrency_limit: 0 },
    preview: false,
    batch_id: 'b1',
    checks: { 7: 'r1', 9: 'r2' },
  })
  await interaction.click(retry)
  await screen.findByText('Success 2 / 2')
  expect(post).toHaveBeenLastCalledWith('/api/user/batch-limits', {
    ids: [9],
    action: 'limits',
    limits: { concurrency_limit: 0 },
    preview: false,
    batch_id: 'b1',
    checks: { 9: 'r2' },
  })
  expect(screen.queryByRole('button', { name: /Retry failed only/ })).toBeNull()
})

it('preserves the batch and subscription ID when a revoke response is lost', async () => {
  const interaction = userEvent.setup()
  const item = {
    target_id: 20,
    user_id: 7,
    username: 'Alice',
    revision: 'r1',
    plan: 'Pro',
    old_end: 1800000000,
    new_end: 1700000000,
  }
  const reply = {
    data: { success: true, data: { batch_id: 'b2', items: [item] } },
  }
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValueOnce(reply)
    .mockRejectedValueOnce(new Error('Network failed'))
    .mockResolvedValueOnce(reply)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AdminBatchDialog mode='subscriptions' ids={[20]} onClose={vi.fn()} />
    </QueryClientProvider>
  )
  await interaction.click(
    await screen.findByRole('button', { name: 'Revoke subscriptions' })
  )
  await interaction.click(screen.getByRole('button', { name: 'Preview' }))
  const apply = await screen.findByRole('button', {
    name: /Apply selected changes/,
  })
  expect(post).toHaveBeenCalledWith('/api/subscription/admin/batch', {
    ids: [20],
    action: 'revoke',
    preview: true,
  })
  await interaction.click(apply)
  await screen.findByRole('alert')
  await interaction.click(apply)
  await screen.findByText('Success 1 / 1')
  expect(post).toHaveBeenCalledTimes(3)
  expect(post.mock.calls[1]).toEqual(post.mock.calls[2])
  expect(post).toHaveBeenLastCalledWith('/api/subscription/admin/batch', {
    ids: [20],
    action: 'revoke',
    preview: false,
    batch_id: 'b2',
    checks: { 20: 'r1' },
  })
})
