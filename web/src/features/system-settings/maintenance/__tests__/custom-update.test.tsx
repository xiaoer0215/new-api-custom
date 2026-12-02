import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/http-client'

import { CustomUpdateSection } from '../custom-update-section'

afterEach(() => {
  vi.restoreAllMocks()
})

test('update progress remains visible while the service restarts and completes after reconnecting', async () => {
  const status = {
    configured: true,
    worker_ready: false,
    repository: 'owner/repo',
    current_version: 'v1.0.4',
    updating: true,
    phase: 'running',
    update_stage: 'downloading',
  }
  const local = vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: status },
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: status },
  })
  const client = new QueryClient()
  const view = render(
    <QueryClientProvider client={client}>
      <CustomUpdateSection />
    </QueryClientProvider>
  )
  try {
    const name = { name: 'Update progress' }
    expect(await screen.findByRole('progressbar', name)).toHaveAttribute(
      'aria-valuenow',
      '1'
    )
    local.mockRejectedValue(new Error('Service restarting'))
    await client.refetchQueries({ queryKey: ['custom-update', 'status'] })
    await screen.findByText('Waiting for the service to reconnect')
    expect(screen.getByRole('progressbar', name)).toHaveAttribute(
      'aria-valuenow',
      '1'
    )
    local.mockResolvedValue({
      data: {
        success: true,
        data: {
          ...status,
          current_version: 'v1.0.5',
          updating: false,
          phase: 'completed',
          update_stage: undefined,
        },
      },
    })
    await client.refetchQueries({ queryKey: ['custom-update', 'status'] })
    await waitFor(() =>
      expect(screen.getByRole('progressbar', name)).toHaveAttribute(
        'aria-valuenow',
        '3'
      )
    )
  } finally {
    view.unmount()
    client.clear()
  }
})
