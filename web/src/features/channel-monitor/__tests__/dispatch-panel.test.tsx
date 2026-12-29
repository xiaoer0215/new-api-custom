import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { policySchema, type DispatchPolicy } from '../dispatch-api'
import { DispatchWorkspace } from '../dispatch-panel'
import type { DispatchPage } from '../section-registry'

const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})
const policy: DispatchPolicy = {
  enabled: false,
  priority_enabled: true,
  capacity_enabled: true,
  load_enabled: true,
  sticky_key_enabled: true,
  pool_enabled: true,
  queue_enabled: true,
  recovery_enabled: true,
  price_enabled: true,
  rejections_enabled: true,
  trace_enabled: true,
  groups: ['A'],
  group_strategies: { A: 'value' },
  queue_size: 5,
  wait_ms: 2000,
  recovery_success: 3,
  cooldown_seconds: 60,
  overflow_percent: 95,
  pools: { team: { concurrency: 6, rpm: 0, tpm: 0 } },
  channels: {
    '21': {
      concurrency: 3,
      rpm: 500,
      tpm: 20000,
      pool: 'team',
      max_rate: 0.06,
      price_block: true,
      auto_resume: true,
    },
  },
}
const path = '/api/channel_monitor/dispatch'
afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
})

it('defaults per-group routing preference for settings saved before this option existed', () => {
  const legacyPolicy: Record<string, unknown> = { ...policy }
  delete legacyPolicy.group_strategies

  const parsed = policySchema.safeParse(legacyPolicy)

  expect(parsed.success).toBe(true)
  if (parsed.success) expect(parsed.data.group_strategies).toEqual({})
})

it('groups dispatch configuration and monitoring while keeping the selected page accessible', async () => {
  const { user } = setup('rates')
  const navigation = screen.getByRole('navigation', {
    name: 'Dispatch management',
  })

  expect(
    within(navigation).getByRole('heading', { name: 'Configuration' })
  ).toBeInTheDocument()
  expect(
    within(navigation).getByRole('heading', { name: 'Observability' })
  ).toBeInTheDocument()
  expect(
    within(navigation).getByRole('button', {
      name: 'Upstream price protection',
    })
  ).toHaveAttribute('aria-current', 'page')

  await user.click(
    within(navigation).getByRole('button', { name: 'Channel limits' })
  )
  expect(
    within(navigation).getByRole('button', { name: 'Channel limits' })
  ).toHaveAttribute('aria-current', 'page')
  expect(
    screen.getByRole('spinbutton', { name: 'Concurrent requests' })
  ).toBeInTheDocument()
})

it('saves an independent routing preference for the selected group', async () => {
  const { put, user } = setup()
  await screen.findByText('Group routing preference')
  const defaultStrategy = screen.getByRole('button', {
    name: /Value for money/,
  })
  expect(defaultStrategy).toHaveAttribute('aria-pressed', 'true')

  await user.click(screen.getByRole('combobox', { name: 'Select group' }))
  await user.click(await screen.findByRole('option', { name: 'B' }))
  await user.click(screen.getByRole('button', { name: /Cost-first/ }))
  await user.click(screen.getByRole('button', { name: 'Save settings' }))
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Save',
    })
  )

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(`${path}/settings`, {
      ...policy,
      group_strategies: { A: 'value', B: 'cost' },
    })
  )
})
function Workspace({ initial }: { initial: DispatchPage }) {
  const [page, setPage] = useState<DispatchPage>(initial)
  return (
    <QueryClientProvider client={client}>
      <DispatchWorkspace
        page={page}
        userId={1}
        changePage={setPage}
        openMonitor={vi.fn()}
        setDirty={vi.fn()}
      >
        health
      </DispatchWorkspace>
    </QueryClientProvider>
  )
}
function setup(initial: DispatchPage = 'policy', status: object = {}) {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data:
        url === `${path}/settings`
          ? {
              policy,
              channels: [{ id: 21, group: 'A', name: 'Main' }],
              groups: ['A', 'B'],
            }
          : status,
    },
  }))
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  render(<Workspace initial={initial} />)
  return { get, put, user: userEvent.setup() }
}

it('retains channel limits across tabs and only submits valid settings after confirmation', async () => {
  const { put, user } = setup()
  await screen.findByText('Advanced dispatch')
  await user.click(screen.getByRole('switch', { name: 'Advanced dispatch' }))
  await user.click(screen.getByRole('button', { name: 'Channel limits' }))
  const limit = screen.getByRole('spinbutton', { name: 'Concurrent requests' })
  await user.clear(limit)
  await user.type(limit, '1000001')
  expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled()
  await user.clear(limit)
  await user.type(limit, '4')
  await user.click(screen.getByRole('button', { name: 'Shared pools' }))
  expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Channel limits' }))
  expect(
    screen.getByRole('spinbutton', { name: 'Concurrent requests' })
  ).toHaveValue(4)
  await user.click(screen.getByRole('button', { name: 'Save settings' }))
  expect(put).not.toHaveBeenCalled()
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Save',
    })
  )
  await waitFor(() =>
    expect(put).toHaveBeenCalledExactlyOnceWith(`${path}/settings`, {
      ...policy,
      enabled: true,
      channels: { '21': { ...policy.channels['21'], concurrency: 4 } },
    })
  )
})

it('keeps unknown rates distinct from a confirmed zero', async () => {
  setup('rates', {
    rates: [
      { channel_id: 21, status: 'current', rate: 0, threshold: 0.06 },
      { channel_id: 22, status: 'unknown', rate: null, threshold: 0.15 },
    ],
  })
  const current = await screen.findByRole('row', { name: /#21 Main/ })
  expect(within(current).getAllByRole('cell')[1]).toHaveTextContent(/^0$/)
  const unknown = screen.getByRole('row', { name: /#22/ })
  expect(within(unknown).getAllByRole('cell')[1]).toHaveTextContent('—')
})

it('requests the full trace for the selected request ID', async () => {
  const { get, user } = setup('traces', {
    traces: [
      {
        request_id: 'req-004',
        channel_id: 21,
        action: 'skip',
        reason: 'pool_concurrency',
      },
    ],
  })
  await user.click(await screen.findByRole('button', { name: 'req-004' }))
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith(`${path}/status`, {
      params: { request_id: 'req-004' },
    })
  )
  expect(screen.getByRole('searchbox')).toHaveValue('req-004')
})

it('blocks overwriting settings with an incomplete response', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { policy: { enabled: true } } },
  })
  render(<Workspace initial='policy' />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Loading failed')
  expect(
    screen.queryByRole('button', { name: 'Save settings' })
  ).not.toBeInTheDocument()
})
