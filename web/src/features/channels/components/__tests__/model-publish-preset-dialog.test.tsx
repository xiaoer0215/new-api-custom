import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { ModelPublishPresetDialog } from '../dialogs/model-publish-preset-dialog'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('publishing checks show each result and start the next channel without waiting for a slow channel', async () => {
  let finishSlow!: (value: unknown) => void
  const slow = new Promise((resolve) => {
    finishSlow = resolve
  })
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel/models/publish/targets') {
      return { data: { success: true, data: [1, 2, 3, 4, 5] } }
    }
    if (url === '/api/channel/groups') {
      return { data: { success: true, data: ['default'] } }
    }
    if (url === '/api/channel/model_inventory') {
      return {
        data: {
          success: true,
          data: {
            revision: 'test',
            channels: [1, 2, 3, 4, 5, 6].map((id) => ({
              id,
              name: `Channel ${id}`,
              type: 1,
              group: id === 1 ? 'default,vip' : 'default',
              models: '',
              status: id === 6 ? 2 : 1,
              tag: null,
            })),
          },
        },
      }
    }
    if (url === '/api/channel/fetch_models/1') return slow
    if (url === '/api/channel/fetch_models/3') {
      throw new Error('Connection timed out')
    }
    return { data: { success: true, data: ['gpt-target'] } }
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: {
        results: [
          {
            model: 'gpt-target',
            available: true,
            error_code: '',
            latency_ms: 1,
          },
        ],
      },
    },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <ModelPublishPresetDialog onClose={vi.fn()} onOpenBatch={vi.fn()} />
    </QueryClientProvider>
  )
  await user.click(screen.getByRole('button', { name: 'Custom model' }))
  await user.type(screen.getByLabelText('Enter model names'), 'gpt-target')
  await user.click(
    await screen.findByRole('checkbox', {
      name: /Select all matching channels/,
    })
  )
  await user.click(
    screen.getByRole('button', { name: 'Fetch and test upstream' })
  )
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith(
      '/api/channel/fetch_models/5',
      expect.anything()
    )
  )
  expect(get).not.toHaveBeenCalledWith(
    '/api/channel/fetch_models/6',
    expect.anything()
  )
  expect(screen.getAllByText('Available').length).toBeGreaterThan(0)
  expect(screen.queryByText('Not returned by upstream')).not.toBeInTheDocument()
  expect(await screen.findAllByText('Website access failed')).not.toHaveLength(
    0
  )
  expect(
    screen.getByRole('button', { name: 'Fetching and testing...' })
  ).toBeDisabled()
  await act(async () => {
    finishSlow({ data: { success: true, data: ['gpt-target'] } })
    await slow
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', {
        name: 'Publish available models (4 channels)',
      })
    ).toBeEnabled()
  )
  await user.type(screen.getByLabelText('Enter model names'), '-new')
  expect(screen.queryByText('Available')).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', {
      name: 'Publish available models (0 channels)',
    })
  ).toBeDisabled()
  client.clear()
})

test('custom publishing confirms the test range and selects only passing channels with their groups', async () => {
  const onOpenBatch = vi.fn()
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel/models/publish/targets') {
      return { data: { success: true, data: [11, 12] } }
    }
    if (url === '/api/channel/groups') {
      return { data: { success: true, data: ['default', 'vip'] } }
    }
    if (url === '/api/channel/model_inventory') {
      return {
        data: {
          success: true,
          data: {
            revision: 'test',
            channels: [
              {
                id: 11,
                name: 'Multi-group channel',
                type: 1,
                group: 'default,vip',
                models: '',
                status: 1,
                tag: null,
              },
              {
                id: 12,
                name: 'Missing model',
                type: 1,
                group: 'default',
                models: '',
                status: 1,
                tag: null,
              },
            ],
          },
        },
      }
    }
    if (url === '/api/channel/fetch_models/12')
      return { data: { success: true, data: [] } }
    return { data: { success: true, data: ['gpt-target'] } }
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: { results: [{ model: 'gpt-target', available: true }] },
    },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <ModelPublishPresetDialog onClose={vi.fn()} onOpenBatch={onOpenBatch} />
    </QueryClientProvider>
  )
  await user.click(screen.getByRole('button', { name: 'Custom model' }))
  await user.type(screen.getByLabelText('Enter model names'), 'gpt-target')
  const fetchButton = screen.getByRole('button', {
    name: 'Fetch and test upstream',
  })
  await user.click(fetchButton)
  expect(await screen.findByRole('alertdialog')).toHaveTextContent(
    'Multi-group channel'
  )
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(get).not.toHaveBeenCalledWith(
    '/api/channel/fetch_models/11',
    expect.anything()
  )
  await user.click(fetchButton)
  await user.click(await screen.findByRole('button', { name: 'Start testing' }))
  await waitFor(() =>
    expect(
      screen.getByRole('checkbox', {
        name: /Select channel Multi-group channel/,
      })
    ).toBeChecked()
  )
  expect(
    screen.getByRole('checkbox', { name: /Select channel Missing model/ })
  ).not.toBeChecked()
  await user.click(
    screen.getByRole('button', { name: 'Fetch and test upstream' })
  )
  await waitFor(() =>
    expect(
      screen.getByRole('button', {
        name: 'Publish available models (1 channels)',
      })
    ).toBeEnabled()
  )
  await user.click(
    screen.getByRole('button', {
      name: 'Publish available models (1 channels)',
    })
  )
  expect(onOpenBatch).toHaveBeenCalledWith(['gpt-target'], [11], {
    11: ['default', 'vip'],
  })
  expect(get).not.toHaveBeenCalledWith(
    '/api/channel/fetch_models/0',
    expect.anything()
  )
})

test('custom publishing shows configured channel models and keeps per-channel target groups', async () => {
  const onOpenBatch = vi.fn()
  const onOpenReview = vi.fn()
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel/models/publish/targets') {
      return { data: { success: true, data: [11] } }
    }
    if (url === '/api/channel/groups') {
      return { data: { success: true, data: ['default', 'vip'] } }
    }
    if (url === '/api/channel/model_inventory') {
      return {
        data: {
          success: true,
          data: {
            revision: 'test',
            channels: [
              {
                id: 11,
                name: 'Alpha',
                type: 1,
                group: 'default,vip',
                models: 'gpt-existing,claude-existing',
                status: 1,
                tag: null,
              },
              {
                id: 12,
                name: 'Disabled',
                type: 1,
                group: 'default',
                models: 'gpt-existing',
                status: 2,
                tag: null,
              },
            ],
          },
        },
      }
    }
    return { data: { success: true, data: ['gpt-custom'] } }
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: { results: [{ model: 'gpt-custom', available: true }] },
    },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <ModelPublishPresetDialog
        onClose={vi.fn()}
        onOpenBatch={onOpenBatch}
        onOpenReview={onOpenReview}
      />
    </QueryClientProvider>
  )

  await user.click(screen.getByRole('button', { name: 'Custom model' }))
  await user.type(screen.getByLabelText('Enter model names'), 'gpt-custom')
  expect(screen.getByText('gpt-existing, claude-existing')).toBeVisible()
  expect(screen.queryByText('Disabled')).not.toBeInTheDocument()
  await user.click(
    screen.getByRole('checkbox', { name: /Select channel Alpha/ })
  )
  await user.click(screen.getByRole('checkbox', { name: /Alpha: vip/ }))
  await user.click(
    screen.getByRole('button', { name: 'Fetch and test upstream' })
  )
  await user.click(
    await screen.findByRole('button', {
      name: 'Publish available models (1 channels)',
    })
  )

  expect(onOpenBatch).toHaveBeenCalledWith(['gpt-custom'], [11], {
    11: ['default'],
  })
  expect(get).not.toHaveBeenCalledWith(
    '/api/channel/fetch_models/12',
    expect.anything()
  )
  await user.click(
    screen.getByRole('button', {
      name: 'Batch test configured channel models',
    })
  )
  expect(onOpenReview).toHaveBeenCalledOnce()
  client.clear()
})

test('custom publishing accepts a batch of models and only publishes channels passing every probe', async () => {
  const onOpenBatch = vi.fn()
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel/models/publish/targets') {
      return { data: { success: true, data: [21] } }
    }
    if (url === '/api/channel/model_inventory') {
      return {
        data: {
          success: true,
          data: {
            revision: 'test',
            channels: [
              {
                id: 21,
                name: 'Ready',
                type: 1,
                group: 'default',
                models: '',
                status: 1,
                tag: null,
              },
              {
                id: 22,
                name: 'Disabled',
                type: 1,
                group: 'default',
                models: '',
                status: 2,
                tag: null,
              },
              {
                id: 23,
                name: 'Excluded',
                type: 1,
                priority: -1,
                group: 'default',
                models: '',
                status: 1,
                tag: null,
              },
            ],
          },
        },
      }
    }
    if (url === '/api/channel/fetch_models/21') {
      return {
        data: { success: true, data: ['gpt-6', 'gpt-6.1'] },
      }
    }
    return { data: { success: true, data: [] } }
  })
  const post = vi.spyOn(api, 'post').mockImplementation(async (url) => {
    if (url === '/api/channel/21/models/probe') {
      return {
        data: {
          success: true,
          data: {
            results: [
              { model: 'gpt-6', available: true, error_code: '' },
              { model: 'gpt-6.1', available: true, error_code: '' },
            ],
          },
        },
      }
    }
    return { data: { success: true, data: {} } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <ModelPublishPresetDialog onClose={vi.fn()} onOpenBatch={onOpenBatch} />
    </QueryClientProvider>
  )

  await user.click(screen.getByRole('button', { name: 'Custom model' }))
  await user.type(screen.getByLabelText('Enter model names'), 'gpt-6, gpt-6.1')
  await user.click(
    screen.getByRole('checkbox', { name: /Select channel Ready/ })
  )
  await user.click(
    screen.getByRole('button', { name: 'Fetch and test upstream' })
  )

  await waitFor(() =>
    expect(
      screen.getByRole('button', {
        name: 'Publish available models (1 channels)',
      })
    ).toBeEnabled()
  )
  await user.click(
    screen.getByRole('button', {
      name: 'Publish available models (1 channels)',
    })
  )
  expect(onOpenBatch).toHaveBeenCalledWith(['gpt-6', 'gpt-6.1'], [21], {
    21: ['default'],
  })
  expect(get).not.toHaveBeenCalledWith(
    '/api/channel/fetch_models/22',
    expect.anything()
  )
  expect(get).not.toHaveBeenCalledWith(
    '/api/channel/fetch_models/23',
    expect.anything()
  )
  expect(post).toHaveBeenCalledWith(
    '/api/models/ensure',
    { model_name: 'gpt-6' },
    expect.anything()
  )
  expect(post).toHaveBeenCalledWith(
    '/api/models/ensure',
    { model_name: 'gpt-6.1' },
    expect.anything()
  )
  client.clear()
})

test('existing model selection shows its associated channels and configured models', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel/models/publish/targets') {
      return { data: { success: true, data: [11] } }
    }
    if (url === '/api/channel/model_inventory') {
      return {
        data: {
          success: true,
          data: {
            revision: 'test',
            channels: [
              {
                id: 11,
                name: 'Alpha',
                type: 1,
                group: 'default,vip',
                models: 'gpt-existing,claude-existing',
                status: 1,
                tag: null,
              },
            ],
          },
        },
      }
    }
    return { data: { success: true, data: [] } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <ModelPublishPresetDialog onClose={vi.fn()} onOpenBatch={vi.fn()} />
    </QueryClientProvider>
  )

  await user.click(
    await screen.findByRole('combobox', { name: 'Select a model' })
  )
  await user.click(await screen.findByRole('option', { name: 'gpt-existing' }))

  expect(screen.getByText('gpt-existing, claude-existing')).toBeVisible()
  expect(screen.getByText('Already associated')).toBeVisible()
  expect(screen.getByText('1 associated channels')).toBeVisible()
  client.clear()
})
