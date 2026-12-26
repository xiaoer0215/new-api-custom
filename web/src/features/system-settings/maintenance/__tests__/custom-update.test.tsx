import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

test('installs a selected version from the five previous custom releases', async () => {
  const status = {
    configured: true,
    worker_ready: true,
    repository: 'owner/repo',
    current_version: 'v1.0.6',
    previous_version: 'v1.0.5',
    rollback_available: true,
  }
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: status },
  })
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: {
        ...status,
        latest_version: 'v1.0.9',
        update_available: true,
        previous_releases: ['v1.0.8', 'v1.0.7', 'v1.0.6', 'v1.0.5', 'v1.0.4'],
      },
    },
  })
  const client = new QueryClient()
  const actor = userEvent.setup()
  const view = render(
    <QueryClientProvider client={client}>
      <CustomUpdateSection />
    </QueryClientProvider>
  )
  try {
    const select = await screen.findByRole('combobox', {
      name: 'Previous five custom releases',
    })
    expect(
      screen.queryByRole('button', {
        name: 'Rollback to previous custom version',
      })
    ).not.toBeInTheDocument()
    await actor.click(select)
    expect(
      screen.getByRole('option', {
        name: /v1\.0\.5.*Previously used/,
      })
    ).toBeVisible()
    expect(
      screen.getByRole('option', { name: 'v1.0.4' })
    ).not.toHaveTextContent('Previously used')
    await actor.click(await screen.findByRole('option', { name: 'v1.0.8' }))
    await actor.click(
      screen.getByRole('button', { name: 'Install selected custom version' })
    )
    expect(
      await screen.findByText(
        'Switch to v1.0.8? The service will restart. Use a version compatible with your current database.'
      )
    ).toBeVisible()
    await actor.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/custom-update/apply', {
        version: 'v1.0.8',
      })
    )
  } finally {
    view.unmount()
    client.clear()
  }
})

test('explains the prerequisite when the running service does not provide the release list', async () => {
  const status = {
    configured: true,
    worker_ready: true,
    repository: 'owner/repo',
    current_version: 'v1.0.39',
  }
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: status },
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: {
        ...status,
        latest_version: 'v1.0.40-beta.2',
        update_available: true,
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
    expect(
      await screen.findByText(
        'Historical versions require the current custom update service. Install the latest release first, then check again.'
      )
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Install custom release' })
    ).toBeEnabled()
    expect(
      screen.getByRole('button', { name: 'Install selected custom version' })
    ).toBeDisabled()
  } finally {
    view.unmount()
    client.clear()
  }
})

test('reports when a supported release has no earlier custom releases', async () => {
  const status = {
    configured: true,
    worker_ready: true,
    repository: 'owner/repo',
    current_version: 'v1.0.6',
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
        previous_releases: [],
        update_available: false,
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
    expect(
      await screen.findByText('No earlier custom releases are available.')
    ).toBeVisible()
    expect(
      screen.getByRole('combobox', { name: 'Previous five custom releases' })
    ).toBeDisabled()
  } finally {
    view.unmount()
    client.clear()
  }
})
