import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { ChannelModelReviewDialog } from '../dialogs/channel-model-review-dialog'

const originalGetAnimations = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'getAnimations'
)

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  if (originalGetAnimations) {
    Object.defineProperty(
      HTMLElement.prototype,
      'getAnimations',
      originalGetAnimations
    )
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  }
})

test.each(['offline', 'delete'] as const)(
  '%s submits only checked unavailable channel-model pairs',
  async (action) => {
    const targets = [
      'working',
      'unavailable',
      'unavailable',
      'keep',
      'skipped',
    ].map((model, i) => ({
      channel_id: i + 1,
      channel_name: 'Channel ' + (i + 1),
      model,
    }))
    vi.spyOn(api, 'get').mockImplementation(async (url) => ({
      data: {
        success: url.endsWith('/1'),
        error_code: url.endsWith('/5') ? 'CHANNEL_REVIEW_SKIPPED' : undefined,
      },
    }))
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { success: true } })
    const client = new QueryClient()
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={client}>
        <ChannelModelReviewDialog
          open
          onOpenChange={vi.fn()}
          initialTargets={targets}
        />
      </QueryClientProvider>
    )
    const all = await screen.findByRole('checkbox', {
      name: 'Select all unavailable models',
    })
    expect(all).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('button', { name: 'Start batch test' }))
    await screen.findByText('Skipped')
    expect(
      screen.getByRole('checkbox', { name: 'Select working' })
    ).toHaveAttribute('aria-disabled', 'true')
    expect(
      screen.getByRole('checkbox', { name: 'Select skipped' })
    ).toHaveAttribute('aria-disabled', 'true')
    await user.click(all)
    const keep = screen.getByRole('checkbox', { name: 'Select keep' })
    expect(keep).toBeChecked()
    await user.click(keep)
    expect(all).toBePartiallyChecked()
    expect(keep).not.toBeChecked()
    await user.click(
      screen.getByRole('button', {
        name:
          action === 'offline'
            ? 'Offline selected'
            : 'Delete selected permanently',
      })
    )
    const confirm = within(await screen.findByRole('alertdialog'))
    expect(confirm.getAllByRole('listitem')).toHaveLength(2)
    expect(confirm.getByText('#2 Channel 2 · unavailable')).toBeVisible()
    expect(confirm.getByText('#3 Channel 3 · unavailable')).toBeVisible()
    await user.click(
      confirm.getByRole('button', {
        name: action === 'offline' ? 'Offline' : 'Delete',
      })
    )
    expect(post).toHaveBeenCalledWith(
      '/api/channel/models/review',
      {
        action,
        pairs: [
          { channel_id: 2, model: 'unavailable' },
          { channel_id: 3, model: 'unavailable' },
        ],
      },
      expect.anything()
    )
    client.clear()
  }
)

test('batch model review runs at most four channel tests concurrently', async () => {
  let active = 0
  let maxActive = 0
  const pending: Array<() => void> = []
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel/models/review/targets') {
      return {
        data: {
          success: true,
          data: {
            skipped_channels: 0,
            targets: Array.from({ length: 6 }, (_, index) => ({
              channel_id: index + 1,
              channel_name: `Channel ${index + 1}`,
              model: `model-${index + 1}`,
            })),
          },
        },
      }
    }
    active++
    maxActive = Math.max(maxActive, active)
    return new Promise((resolve) => {
      pending.push(() => {
        active--
        resolve({ data: { success: true, message: 'ok', time: 0.01 } })
      })
    })
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <ChannelModelReviewDialog open onOpenChange={vi.fn()} />
    </QueryClientProvider>
  )

  await user.click(
    await screen.findByRole('button', { name: 'Start batch test' })
  )
  await waitFor(() => expect(pending).toHaveLength(4))
  expect(maxActive).toBe(4)

  pending.shift()?.()
  await waitFor(() => expect(pending).toHaveLength(4))
  expect(maxActive).toBe(4)

  let completed = 1
  while (completed < 6) {
    await waitFor(() => expect(pending.length).toBeGreaterThan(0))
    pending.shift()?.()
    completed++
  }
  await waitFor(() =>
    expect(
      get.mock.calls.filter(([url]) => url.startsWith('/api/channel/test/'))
    ).toHaveLength(6)
  )
  client.clear()
})

test('batch model review shows the classified reason instead of a generic failure', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel/models/review/targets') {
      return {
        data: {
          success: true,
          data: {
            skipped_channels: 0,
            targets: [
              { channel_id: 1, channel_name: 'Primary', model: 'gpt-6' },
            ],
          },
        },
      }
    }
    return {
      data: {
        success: false,
        error_code: 'insufficient_quota',
        message: 'quota exceeded',
      },
    }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <ChannelModelReviewDialog open onOpenChange={vi.fn()} />
    </QueryClientProvider>
  )

  await user.click(
    await screen.findByRole('button', { name: 'Start batch test' })
  )

  expect(await screen.findByText('Insufficient balance')).toBeVisible()
  expect(screen.queryByText('Failed')).not.toBeInTheDocument()
  expect(get).toHaveBeenCalledWith(
    '/api/channel/test/1',
    expect.objectContaining({ params: { model: 'gpt-6', review: 1 } })
  )
  client.clear()
})
