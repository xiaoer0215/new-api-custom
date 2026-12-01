import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { UserQuotaCompensationDialog } from '../user-quota-compensation-dialog'

const clients: QueryClient[] = []
afterEach(() => clients.splice(0).forEach((client) => client.clear()))

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  clients.push(client)
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: ['default', 'bundle', 'auto'] },
  })
  return render(
    <QueryClientProvider client={client}>
      <UserQuotaCompensationDialog
        open
        onOpenChange={vi.fn()}
        onCompleted={vi.fn()}
      />
    </QueryClientProvider>
  )
}

it('previews balance credits without API request limits', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: { count: 1, total_quota: 1000000 } },
  })
  renderDialog()
  expect(screen.queryByLabelText('Requests per minute')).not.toBeInTheDocument()
  const preview = screen.getByRole('button', { name: 'Preview recipients' })
  await waitFor(() => expect(preview).toBeEnabled())
  fireEvent.click(preview)
  await screen.findByText('Estimated total Credits')
  expect(post).toHaveBeenCalledWith(
    '/api/user/quota-compensation/preview',
    expect.objectContaining({ mode: 'credits', multiplier: 1.5 })
  )
  expect(post.mock.calls[0][1]).not.toHaveProperty('rpm')
  fireEvent.click(
    screen.getByRole('button', { name: 'Temporary group compensation' })
  )
  expect(screen.queryByText('Estimated total Credits')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Grant compensation' })
  ).not.toBeInTheDocument()
})

it('submits the selected group with replacement rate, expiry and request limits', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: { count: 1, total_quota: 0, granted: 1, failed: 0 },
    },
  })
  renderDialog()
  await screen.findByText('bundle')
  fireEvent.click(
    screen.getByRole('button', { name: 'Temporary group compensation' })
  )
  expect(
    screen.getByRole('button', { name: 'Temporary group compensation' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(
    screen.getByRole('button', { name: 'Preview recipients' })
  ).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Compensation group'), {
    target: { value: 'outage-bundle' },
  })
  fireEvent.change(screen.getByLabelText('System channel group'), {
    target: { value: 'bundle' },
  })
  fireEvent.change(screen.getByLabelText('Requests per minute'), {
    target: { value: '12' },
  })
  fireEvent.change(screen.getByLabelText('Concurrent requests'), {
    target: { value: '2' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Preview recipients' }))
  const grant = await screen.findByRole('button', {
    name: 'Grant compensation',
  })
  expect(screen.queryByText('Estimated total Credits')).not.toBeInTheDocument()
  expect(post).toHaveBeenCalledWith(
    '/api/user/quota-compensation/preview',
    expect.objectContaining({
      mode: 'group',
      target_group: 'outage-bundle',
      system_group: 'bundle',
      multiplier: 0.01,
      rpm: 12,
      request_concurrency: 2,
      expires_at: expect.any(Number),
    })
  )
  fireEvent.click(grant)
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/user/quota-compensation/execute',
      expect.objectContaining({
        mode: 'group',
        target_group: 'outage-bundle',
        multiplier: 0.01,
        batch_id: expect.any(String),
      })
    )
  )
})
