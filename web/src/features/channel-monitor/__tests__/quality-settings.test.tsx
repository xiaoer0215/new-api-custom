import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { QualitySettings } from '../quality-settings'

const original = useAuthStore.getState()
const endpoint = '/api/channel/quality/settings'
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})
afterEach(() => {
  cleanup()
  useAuthStore.setState(original)
  client.clear()
  vi.restoreAllMocks()
})
function renderSettings(allowed: boolean) {
  useAuthStore.setState({
    auth: {
      ...original.auth,
      user: {
        id: 3,
        role: 10,
        username: 'operator',
        permissions: {
          admin_permissions: {
            channel: { read: true, sensitive_write: allowed },
          },
        },
      },
    },
  })
  const get = vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        user_visible: true,
        console_enabled: true,
        config: {
          enabled: true,
          groups: ['A'],
          block_groups: ['A'],
          models: ['test-model'],
          hours: 1,
          prompt: '',
        },
        default_prompt: 'example',
        abilities: ['A', 'B'].map((group, i) => ({
          channel_id: i + 1,
          group,
          model: 'test-model',
        })),
      },
    },
  })
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  render(
    <QueryClientProvider client={client}>
      <QualitySettings />
    </QueryClientProvider>
  )
  return { get, put, user: userEvent.setup() }
}
it('keeps the plan private for readers', () => {
  const { get } = renderSettings(false)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  expect(get).not.toHaveBeenCalled()
})
it('changes user visibility without saving a draft or restarting probes', async () => {
  const { put, user } = renderSettings(true)
  client.setQueryData(['status'], {})
  await user.click(
    screen.getByRole('button', { name: 'Quality test settings' })
  )
  const toggle = await screen.findByRole('switch', {
    name: 'Show group quality to users',
  })
  expect(toggle).toBeChecked()
  await user.click(toggle)
  await waitFor(() => expect(toggle).not.toBeChecked())
  expect(put).toHaveBeenCalledExactlyOnceWith(
    '/api/channel/quality/visibility',
    { visible: false }
  )
  await waitFor(() =>
    expect(client.getQueryState(['status'])?.isInvalidated).toBe(true)
  )
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})
it('groups the visibility and automatic-test switches in a responsive settings section', async () => {
  const { user } = renderSettings(true)
  await user.click(
    screen.getByRole('button', { name: 'Quality test settings' })
  )

  const switchGroup = await screen.findByRole('group', {
    name: 'Quality test settings',
  })
  expect(switchGroup).toHaveClass('grid-cols-1', 'sm:grid-cols-2')
  expect(
    within(switchGroup).getByRole('switch', {
      name: 'Show group quality to users',
    })
  ).toBeChecked()
  expect(
    within(switchGroup).getByRole('switch', {
      name: 'Enable automatic quality tests',
    })
  ).toBeChecked()
})
it('updates both views from the same plan and keeps blocking independent', async () => {
  const { get, put, user } = renderSettings(true)
  const views = [
    ['group-quality', 3, 'zh'],
    ['quality-results', 3],
  ]
  for (const key of views) client.setQueryData(key, [])
  expect(get).not.toHaveBeenCalled()
  await user.click(
    screen.getByRole('button', { name: 'Quality test settings' })
  )
  const choices = within(await screen.findByRole('group', { name: 'Groups' }))
  expect(get).toHaveBeenCalledExactlyOnceWith(endpoint)
  await user.click(choices.getByRole('checkbox', { name: 'B' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  expect(put).toHaveBeenCalledExactlyOnceWith(
    endpoint,
    expect.objectContaining({
      enabled: true,
      groups: ['A', 'B'],
      block_groups: ['A'],
      models: ['test-model'],
    })
  )
  for (const key of views) {
    expect(client.getQueryState(key)?.isInvalidated).toBe(true)
  }
})
