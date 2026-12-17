import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/http-client'

import { CustomUpdateSection } from '../custom-update-section'

afterEach(() => {
  vi.restoreAllMocks()
})

test('the installed release still shows its formatted changelog without external images', async () => {
  const status = {
    configured: true,
    worker_ready: true,
    repository: 'owner/repo',
    current_version: 'v1.0.6',
    backup_storage: {
      path: '/mnt/docker',
      bytes: 310000000,
      image: 'local:backup',
    },
  }
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: status },
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: {
        ...status,
        latest_version: 'v1.0.6',
        release_notes:
          '- Progress details\n\n[Compare](../../compare/v1.0.5...v1.0.6)\n\n![External](https://example.com/image.png)',
      },
    },
  })
  const client = new QueryClient()
  const view = render(
    <QueryClientProvider client={client}>
      <CustomUpdateSection />
    </QueryClientProvider>
  )
  try {
    await screen.findByRole('heading', { name: 'Changelog' })
    expect(screen.getByText('/mnt/docker')).toBeVisible()
    expect(screen.getByText('Estimated size: 0.31 GB')).toBeVisible()
    expect(await screen.findByRole('listitem')).toHaveTextContent(
      'Progress details'
    )
    expect(screen.getByRole('link', { name: 'Compare' })).toHaveAttribute(
      'href',
      'https://github.com/owner/repo/compare/v1.0.5...v1.0.6'
    )
    expect(screen.queryByRole('img', { name: 'External' })).toBeNull()
  } finally {
    view.unmount()
    client.clear()
  }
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
