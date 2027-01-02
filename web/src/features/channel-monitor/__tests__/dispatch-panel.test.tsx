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
import { channelRows } from '../dispatch-channel-rows'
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
  auto_pool_enabled: true,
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
  auto_pools: {},
  channels: {
    '21': {
      concurrency: 3,
      rpm: 500,
      tpm: 20000,
      pool: 'team',
      auto_pool: false,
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

it('switches dispatch pages with tabs and keeps the selected one accessible', async () => {
  const { user } = setup('rates')
  const navigation = within(
    screen.getByRole('tablist', { name: 'Dispatch management' })
  )
  expect(
    navigation.getByRole('tab', {
      name: 'Upstream price protection',
      selected: true,
    })
  ).toBeInTheDocument()
  await user.click(navigation.getByRole('tab', { name: 'Channel limits' }))
  expect(
    navigation.getByRole('tab', { name: 'Channel limits', selected: true })
  ).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Edit' }))
  expect(
    within(await screen.findByRole('dialog')).getByRole('spinbutton', {
      name: 'Concurrent requests',
    })
  ).toBeInTheDocument()
})

it('loads dispatch traces from the persistent 30-day history endpoint', async () => {
  const { get } = setup('traces')
  await screen.findByText('Dispatch history is stored for 30 days.')

  expect(get).toHaveBeenCalledWith(`${path}/history`, {
    params: undefined,
  })
  expect(get).not.toHaveBeenCalledWith(`${path}/status`, expect.anything())
})

it('filters gateway rejections by time, group, reason and request ID', async () => {
  const { get, user } = setup('rejections', {
    rejections: [
      { reason: 'system_cpu_overloaded', count: 2, last_at: 1700000000 },
    ],
    trend: [{ at: 1700000000, count: 2 }],
    traces: [
      {
        request_id: 'gateway-503',
        action: 'reject',
        http_status: 503,
        reason: 'system_cpu_overloaded',
        stage: 'performance',
        group: 'A',
      },
    ],
  })
  expect(await screen.findByText('HTTP 503 · Performance')).toBeInTheDocument()
  expect(screen.getByText('Rejection trend · UTC')).toBeInTheDocument()
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Time range' }),
    '7'
  )
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Filter by group' }),
    'A'
  )
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Rejection reason' }),
    'system_cpu_overloaded'
  )
  await user.click(await screen.findByRole('button', { name: 'gateway-503' }))
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith(`${path}/history`, {
      params: {
        request_id: 'gateway-503',
        group: 'A',
        days: 7,
        action: 'reject',
        reason: 'system_cpu_overloaded',
      },
    })
  )
})

it('shows queue duration, priority, key slot and incomplete live data', async () => {
  setup('traces', {
    traces: [
      {
        request_id: 'trace-1',
        channel_id: 21,
        action: 'queue',
        reason: 'concurrency',
        queue_ms: 41,
      },
      {
        request_id: 'trace-1',
        channel_id: 21,
        action: 'candidate',
        reason: 'scored',
        priority: 0,
        score: 0.75,
        weight: 5,
      },
      {
        request_id: 'trace-1',
        channel_id: 21,
        action: 'key',
        reason: 'channel_key',
        key_slot: 2,
        live_only: true,
        truncated: true,
      },
    ],
  })
  expect(await screen.findByText('41 ms')).toBeInTheDocument()
  expect(
    screen.getByText('Priority 0 · Dispatch score 0.75 · Weight 5')
  ).toBeInTheDocument()
  expect(screen.getByText('Key slot #2')).toBeInTheDocument()
  expect(screen.getByText('Live only · Incomplete')).toBeInTheDocument()
})

it('shows a Redis shared-state failure instead of implying channels are idle', async () => {
  setup('load', {
    capacity: {
      '21': {
        state_available: false,
        in_flight: 0,
        waiting: 0,
        rpm: 0,
        tpm: 0,
        effective_concurrency: 0,
        cooldown_until: 0,
        pool_in_flight: 0,
        pool_rpm: 0,
        pool_tpm: 0,
      },
    },
  })

  expect(
    await screen.findByText(
      'Shared dispatch state is unavailable. New requests are blocked until Redis is restored.'
    )
  ).toHaveAttribute('role', 'alert')
  expect(
    within(screen.getByRole('row', { name: /#21 Main/ })).getAllByRole(
      'cell'
    )[1]
  ).toHaveTextContent('Unavailable')
})

it('refreshes the persistent history query from the dispatch history panel', async () => {
  const { get, user } = setup('traces')
  await screen.findByText('Dispatch history is stored for 30 days.')
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith(`${path}/history`, { params: undefined })
  )
  get.mockClear()

  await user.click(screen.getByRole('button', { name: 'Refresh' }))

  await waitFor(() =>
    expect(get).toHaveBeenCalledWith(`${path}/history`, { params: undefined })
  )
})

it('keeps tuning local to the selected group and checks the total before saving', async () => {
  const { put, user } = setup()
  await user.click(
    await screen.findByRole('switch', { name: 'Customize group scoring' })
  )
  const cost = screen.getByRole('spinbutton', { name: 'Upstream cost' })
  await user.clear(cost)
  await user.type(cost, '10')
  expect(screen.getByText('105 / 100')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled()
  const success = screen.getByRole('spinbutton', { name: 'Success rate' })
  await user.clear(success)
  await user.type(success, '20')
  await user.click(screen.getByRole('combobox', { name: 'Select group' }))
  await user.click(await screen.findByRole('option', { name: 'B' }))
  expect(
    screen.getByRole('switch', { name: 'Customize group scoring' })
  ).not.toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Save settings' }))
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Save',
    })
  )
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      `${path}/settings`,
      expect.objectContaining({
        group_tuning: {
          A: expect.objectContaining({
            weights: expect.objectContaining({ cost: 10, success: 20 }),
          }),
        },
      })
    )
  )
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
function Workspace(props: {
  initial: DispatchPage
  channelGroup?: string
  changeFilters?: (next: object, replace?: boolean) => void
}) {
  const [page, setPage] = useState<DispatchPage>(props.initial)
  return (
    <QueryClientProvider client={client}>
      <DispatchWorkspace
        page={page}
        userId={1}
        changePage={setPage}
        openMonitor={vi.fn()}
        setDirty={vi.fn()}
        filters={
          props.channelGroup ? { channelGroup: props.channelGroup } : undefined
        }
        changeFilters={props.changeFilters}
      >
        health
      </DispatchWorkspace>
    </QueryClientProvider>
  )
}
function setup(
  initial: DispatchPage = 'policy',
  status: object = {},
  channels: object[] = [{ id: 21, group: 'A', name: 'Main', status: 1 }],
  options: {
    selectable?: string[]
    selectableFailureCount?: number
    saved?: DispatchPolicy
    channelGroup?: string
  } = {}
) {
  let selectableRequestCount = 0
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    let data: object = status
    if (url === `${path}/settings`) {
      data = {
        policy: options.saved ?? policy,
        channels,
        groups: ['A', 'B', 'legacy-admin'],
      }
    } else if (url === '/api/group/selectable') {
      selectableRequestCount += 1
      if (selectableRequestCount <= (options.selectableFailureCount ?? 0)) {
        return {
          data: { success: false, message: 'Groups unavailable' },
        }
      }
      data = options.selectable ?? ['A', 'B']
    }
    return { data: { success: true, data } }
  })
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  const changeFilters = vi.fn()
  render(
    <Workspace
      initial={initial}
      channelGroup={options.channelGroup}
      changeFilters={options.channelGroup ? changeFilters : undefined}
    />
  )
  return { get, put, changeFilters, user: userEvent.setup() }
}

it.each(['channels', 'load', 'rates', 'traces', 'rejections'] as const)(
  'uses selectable groups on %s even when the old gateway and URL supply other groups',
  async (page) => {
    const { changeFilters, get } = setup(
      page,
      {},
      [{ id: 21, group: 'A, internal', name: 'Main', status: 1 }],
      { channelGroup: 'internal' }
    )
    const select = await screen.findByRole('combobox', {
      name: 'Filter by group',
    })
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['All groups', 'A', 'B'])
    expect(select).toHaveValue('')
    await waitFor(() =>
      expect(changeFilters).toHaveBeenCalledWith(
        expect.objectContaining({ channelGroup: undefined }),
        true
      )
    )
    expect(get).not.toHaveBeenCalledWith(`${path}/history`, {
      params: expect.objectContaining({ group: 'internal' }),
    })
  }
)

it('keeps unavailable memberships out of channel rows, search, and the edit dialog', async () => {
  const { user } = setup('channels', {}, [
    { id: 21, group: 'A, internal', name: 'Main', status: 1 },
  ])
  const table = within(
    await screen.findByRole('table', { name: 'Channel limits' })
  )
  expect(table.getByText('A')).toBeVisible()
  expect(table.queryByText('internal')).not.toBeInTheDocument()
  await user.click(table.getByRole('button', { name: 'Edit' }))
  const dialog = within(await screen.findByRole('dialog'))
  expect(dialog.getByText('A')).toBeVisible()
  expect(dialog.queryByText('internal')).not.toBeInTheDocument()
  await user.keyboard('{Escape}')
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  await user.type(screen.getByRole('searchbox'), 'internal')
  expect(table.getByText('No matching channels')).toBeInTheDocument()
})

it('preserves hidden policy scope when selecting a visible group and saving', async () => {
  const saved = { ...policy, enabled: true, groups: ['legacy-admin'] }
  const { user, put } = setup('policy', {}, [], { saved })
  await screen.findByText('Group routing preference')
  expect(screen.queryAllByText('legacy-admin')).toHaveLength(0)
  expect(
    screen.queryByText('Leave empty to apply to all groups.')
  ).not.toBeInTheDocument()
  await user.click(screen.getByLabelText('Apply to groups'))
  expect(
    screen.queryByRole('option', { name: 'legacy-admin' })
  ).not.toBeInTheDocument()
  await user.click(await screen.findByRole('option', { name: 'B' }))
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('button', { name: 'Save settings' }))
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Save',
    })
  )
  await waitFor(() =>
    expect(put).toHaveBeenCalledExactlyOnceWith(`${path}/settings`, {
      ...saved,
      groups: ['legacy-admin', 'B'],
    })
  )
})

it('does not fall back to raw memberships when no groups are selectable', async () => {
  setup('load', {}, undefined, { selectable: [] })
  const filter = await screen.findByRole('combobox', {
    name: 'Filter by group',
  })
  expect(within(filter).getAllByRole('option')).toHaveLength(1)
  expect(filter).toHaveValue('')
})

it('offers retry without exposing legacy groups on an invalid selectable response', async () => {
  const { user } = setup('channels', {}, undefined, {
    selectableFailureCount: 1,
  })
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Groups unavailable'
  )
  expect(screen.queryByText('legacy-admin')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  const filter = await screen.findByRole('combobox', {
    name: 'Filter by group',
  })
  expect(
    within(filter).queryByRole('option', { name: 'legacy-admin' })
  ).not.toBeInTheDocument()
  expect(within(filter).getByRole('option', { name: 'B' })).toBeVisible()
})

it('edits in a separate dialog and discards canceled or dismissed changes', async () => {
  const { user, put } = setup('channels')
  const table = await screen.findByRole('table', { name: 'Channel limits' })
  const edit = within(table).getByRole('button', { name: 'Edit' })
  const initialRows = within(table).getAllByRole('row').length
  await user.click(edit)
  const dialog = await screen.findByRole('dialog')
  expect(table).not.toContainElement(dialog)
  expect(within(table).getAllByRole('row', { hidden: true })).toHaveLength(
    initialRows
  )
  const limit = within(dialog).getByRole('spinbutton', {
    name: 'Concurrent requests',
  })
  await user.clear(limit)
  await user.type(limit, '17')
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled()
  await user.click(edit)
  expect(
    screen.getByRole('spinbutton', { name: 'Concurrent requests' })
  ).toHaveValue(3)
  await user.click(screen.getByRole('button', { name: 'Reset' }))
  expect(
    screen.getByRole('spinbutton', { name: 'Concurrent requests' })
  ).toHaveValue(0)
  await user.keyboard('{Escape}')
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled()
  expect(put).not.toHaveBeenCalled()
})

it('shows the current upstream ratio separately from its protection limit', async () => {
  setup('channels', {}, [
    {
      id: 21,
      group: 'A',
      name: 'Main',
      status: 1,
      upstream_ratio: 0.08,
      pricing_model: 'gpt-test',
    },
  ])

  const table = await screen.findByRole('table', { name: 'Channel limits' })
  const row = within(table).getByRole('row', { name: /Main/ })
  expect(within(row).getByText('Upstream rate 0.08×')).toBeInTheDocument()
  expect(
    within(row).getByText('Maximum upstream multiplier')
  ).toBeInTheDocument()
  expect(within(row).getByText('0.06×')).toBeInTheDocument()
})

it('retains channel limits across tabs and only submits valid settings after confirmation', async () => {
  const { put, user } = setup()
  await screen.findByText('Advanced dispatch')
  await user.click(screen.getByRole('switch', { name: 'Advanced dispatch' }))
  await user.click(screen.getByRole('tab', { name: 'Channel limits' }))
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  const limit = screen.getByRole('spinbutton', { name: 'Concurrent requests' })
  await user.clear(limit)
  await user.type(limit, '1000001')
  expect(screen.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
  await user.clear(limit)
  await user.type(limit, '4')
  await user.click(screen.getByRole('button', { name: 'Apply changes' }))
  expect(put).not.toHaveBeenCalled()
  await user.click(screen.getByRole('tab', { name: 'Shared pools' }))
  expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
  await user.click(screen.getByRole('tab', { name: 'Channel limits' }))
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  expect(
    screen.getByRole('spinbutton', { name: 'Concurrent requests' })
  ).toHaveValue(4)
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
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

it('keeps enabled rows first when the operator requests all channels', async () => {
  const { user } = setup('channels', {}, [
    { id: 21, name: 'Paused', group: 'A', status: 2 },
    { id: 22, name: 'Blocked', group: 'A', status: 1, priority: -1 },
    { id: 23, name: 'Available', group: 'A', status: 1 },
  ])
  const status = await screen.findByRole('combobox', { name: 'Status' })
  await user.selectOptions(status, 'all')
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('Available')
})

it('filters load and rate data by exact membership and keeps the group when changing tabs', async () => {
  const data = {
    capacity: {
      '21': { state_available: true, in_flight: 3 },
      '22': { state_available: true, in_flight: 2 },
    },
    rates: [
      { channel_id: 21, rate: 0.08, threshold: 0.1, status: 'current' },
      { channel_id: 22, rate: 0.15, threshold: 0.2, status: 'current' },
    ],
  }
  const { user } = setup(
    'load',
    data,
    [
      { id: 21, name: 'First', group: 'A, B', status: 1 },
      { id: 22, name: 'Second', group: 'AB', status: 1 },
    ],
    { selectable: ['A', 'B', 'AB'] }
  )
  await screen.findByText('#22 Second')
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Filter by group' }),
    'B'
  )
  expect(screen.getByText('#21 First')).toBeInTheDocument()
  expect(screen.queryByText('#22 Second')).not.toBeInTheDocument()
  await user.click(
    screen.getByRole('tab', { name: 'Upstream price protection' })
  )
  await screen.findByText('0.08')
  const groups = screen.getByRole('combobox', { name: 'Filter by group' })
  expect(groups).toHaveValue('B')
  expect(screen.queryByText('0.15')).not.toBeInTheDocument()
  await user.selectOptions(groups, 'AB')
  expect(screen.getByText('0.15')).toBeInTheDocument()
  expect(screen.queryByText('0.08')).not.toBeInTheDocument()
  await user.selectOptions(groups, '')
  expect(screen.getByText('0.08')).toBeInTheDocument()
})

it('includes healthy defaults and reset channels in the configured view without writing settings', async () => {
  const { user, put } = setup('channels', {}, [
    { id: 21, name: 'Custom rule', group: 'A', status: 1 },
    { id: 22, name: 'Uses defaults', group: 'A, B', status: 1 },
    { id: 23, name: 'Out of scope', group: 'B', status: 1 },
    { id: 24, name: 'Manual', group: 'A', status: 2 },
    { id: 25, name: 'Disabled', group: 'A', status: 3 },
    { id: 26, name: 'Excluded', group: 'A', status: 1, priority: -1 },
    { id: 27, name: 'Blocked', group: 'A', status: 1, traffic_blocked: true },
    { id: 28, name: 'Unknown status', group: 'A' },
  ])
  const table = within(
    await screen.findByRole('table', { name: 'Channel limits' })
  )
  const state = screen.getByRole('combobox', { name: 'Status' })
  await user.click(screen.getByRole('button', { name: 'Configured 2' }))
  expect(state).toHaveValue('configured')
  expect(table.getAllByRole('row')).toHaveLength(3)
  expect(table.getByText('Uses defaults')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled()
  const custom = within(table.getByRole('row', { name: /Custom rule/ }))
  await user.click(custom.getByRole('button', { name: 'Edit' }))
  await user.click(screen.getByRole('button', { name: 'Reset' }))
  await user.click(screen.getByRole('button', { name: 'Apply changes' }))
  expect(custom.getByText('No limits')).toBeInTheDocument()
  expect(table.getAllByRole('row')).toHaveLength(3)
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Filter by group' }),
    'B'
  )
  expect(table.getByText('No matching channels')).toBeInTheDocument()
  await user.selectOptions(state, 'enabled')
  expect(table.getByText('Out of scope')).toBeInTheDocument()
  expect(table.getByText('Uses defaults')).toBeInTheDocument()
  expect(put).not.toHaveBeenCalled()
})

it('filters exact multi-group memberships and preserves per-channel drafts across status changes', async () => {
  const { user, put } = setup('channels', {}, [
    { id: 21, name: 'Main', group: 'A, B, A', status: 1 },
    { id: 22, name: 'Backup', group: 'AB', status: 2 },
    { id: 23, name: 'Spare', group: 'B', status: 3 },
    {
      id: 24,
      name: 'Held',
      group: 'B',
      status: 1,
      traffic_blocked: true,
      block_reason: 'balance_insufficient',
    },
    { id: 25, name: 'Other', group: 'A', status: 1, priority: -1 },
  ])
  const table = within(
    await screen.findByRole('table', { name: 'Channel limits' })
  )
  const status = screen.getByRole('combobox', { name: 'Status' })
  expect(status).toHaveValue('enabled')
  expect(table.queryByText('Backup')).not.toBeInTheDocument()
  expect(table.queryByText('Held')).not.toBeInTheDocument()
  await user.selectOptions(status, 'all')
  expect(table.getByText('Manually stopped')).toBeInTheDocument()
  expect(table.getByText('Auto disabled')).toBeInTheDocument()
  expect(table.getAllByText('Traffic blocked')).toHaveLength(2)
  expect(table.getByText('Priority blocked')).toBeInTheDocument()
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Filter by group' }),
    'B'
  )
  expect(table.queryByText('Backup')).not.toBeInTheDocument()
  expect(table.getByText('Main')).toBeInTheDocument()
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Status' }),
    'blocked'
  )
  expect(table.getByText('Insufficient balance')).toBeInTheDocument()
  await user.click(table.getByRole('button', { name: 'Edit' }))
  await user.selectOptions(
    within(await screen.findByRole('dialog')).getByRole('combobox', {
      name: 'Shared pool',
    }),
    'team'
  )
  await user.click(screen.getByRole('button', { name: 'Apply changes' }))
  expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue(
    'blocked'
  )
  expect(screen.getByRole('combobox', { name: 'Filter by group' })).toHaveValue(
    'B'
  )
  await user.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(status).toHaveValue('enabled')
  await user.selectOptions(status, 'all')
  await user.type(screen.getByRole('searchbox'), '#24')
  expect(table.getByText('team')).toBeInTheDocument()
  expect(table.queryByText('Main')).not.toBeInTheDocument()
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
      channels: {
        ...policy.channels,
        '24': expect.objectContaining({ pool: 'team', concurrency: 0 }),
      },
    })
  )
})

it('clears obsolete administrative blocks but keeps active health blocks after a refresh', () => {
  const channels = [21, 22, 23].map((id) => ({
    id,
    name: 'Main',
    group: 'A',
    status: 1,
    traffic_blocked: false,
  }))
  const rows = channelRows(channels, policy, undefined, [
    { channel_id: 21, dispatch_mode: 'automatic_block' },
    { channel_id: 22, dispatch_mode: 'excluded' },
    { channel_id: 23, dispatch_mode: 'slow_block' },
  ])
  expect(rows.map(({ state }) => state)).toEqual([
    'enabled',
    'enabled',
    'blocked',
  ])
  expect(rows[2].reason).toBe('slow_block')
})

it('shows live price holds only for groups where the saved policy applies', () => {
  const channels = [{ id: 21, name: 'Main', group: 'A,B', status: 1 }]
  const live = {
    rates: [
      {
        channel_id: 21,
        rate: 0.12,
        threshold: 0.06,
        blocked: true,
        at: 1,
        alert: true,
        status: 'current',
      },
    ],
    rejections: [],
    traces: [],
    capacity: {},
  }
  const saved = { ...policy, enabled: true }
  expect(channelRows(channels, saved, live, undefined, 'A')[0]).toMatchObject({
    state: 'blocked',
    reason: 'price_guard',
  })
  expect(channelRows(channels, saved, live, undefined, 'B')[0].state).toBe(
    'enabled'
  )
  expect(channelRows(channels, policy, live, undefined)[0].state).toBe(
    'enabled'
  )
  expect(
    channelRows(
      channels,
      saved,
      live,
      [{ channel_id: 21, dispatch_mode: 'slow_block' }],
      'B'
    )[0]
  ).toMatchObject({ state: 'blocked', reason: 'slow_block' })
})

it('keeps an edited channel on a different page and resets pagination when filtering', async () => {
  const list = Array.from({ length: 16 }, (_, i) => ({
    id: 21 + i,
    name: `Line ${i + 1}`,
    group: 'A',
    status: 1,
  }))
  const { user } = setup('channels', {}, list)
  await user.click(await screen.findByRole('button', { name: 'Next page' }))
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  const rpm = screen.getByRole('spinbutton', { name: 'RPM' })
  await user.clear(rpm)
  await user.type(rpm, '120')
  await user.click(screen.getByRole('button', { name: 'Apply changes' }))
  await user.click(screen.getByRole('button', { name: 'Previous page' }))
  expect(screen.queryByText('Line 16')).not.toBeInTheDocument()
  await user.type(screen.getByRole('searchbox'), 'Line 16')
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  expect(screen.getByRole('spinbutton', { name: 'RPM' })).toHaveValue(120)
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  await user.click(screen.getByRole('button', { name: 'Discard changes' }))
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  expect(screen.getByRole('spinbutton', { name: 'RPM' })).toHaveValue(0)
})

it('saves a minimum net margin without requiring a multiplier', async () => {
  const { put, user } = setup('channels')
  await user.click(await screen.findByRole('button', { name: 'Edit' }))
  const rate = screen.getByRole('spinbutton', {
    name: 'Maximum upstream multiplier',
  })
  await user.clear(rate)
  await user.type(rate, '0')
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Price protection basis' }),
    'margin'
  )
  const margin = screen.getByRole('spinbutton', {
    name: 'Minimum margin after commission (%)',
  })
  await user.clear(margin)
  await user.type(margin, '12.5')
  expect(
    screen.getByRole('switch', { name: 'Pause when the rule is triggered' })
  ).toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Apply changes' }))
  await user.click(screen.getByRole('button', { name: 'Save settings' }))
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Save',
    })
  )
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      `${path}/settings`,
      expect.objectContaining({
        channels: {
          '21': expect.objectContaining({
            max_rate: 0,
            price_basis: 'margin',
            min_margin: 12.5,
            price_block: true,
          }),
        },
      })
    )
  )
})

it('shows only a confirmed shared balance and preserves unverified usage', async () => {
  const { get } = setup('pools', {
    members: [
      {
        id: 21,
        name: 'Main',
        calls: 2,
        tokens: 22,
        amount: 10,
        unit: 'USD',
        read_at: 1,
        status: 'ok',
      },
    ],
    calls: 2,
    tokens: 22,
    cost: 0.01,
    known_calls: 1,
    shared_wallet: true,
    balance: 10,
    unit: 'USD',
  })
  expect(await screen.findByText('0.01 USD (1/2)')).toBeVisible()
  expect(screen.getByText('Shared wallet balance')).toBeVisible()
  expect(get).toHaveBeenCalledWith(`${path}/pool`, { params: { name: 'team' } })
})

it('keeps unknown rates distinct from a confirmed zero', async () => {
  setup('rates', {
    rates: [
      { channel_id: 21, status: 'current', rate: 0, threshold: 0.06 },
      { channel_id: 22, status: 'unknown', rate: null, threshold: 0.15 },
    ],
  })
  const current = await screen.findByRole('row', { name: /#21 Main/ })
  expect(within(current).getAllByRole('cell')[1]).toHaveAccessibleName('0')
  const unknown = screen.getByRole('row', { name: /#22/ })
  expect(within(unknown).getAllByRole('cell')[1]).toHaveAccessibleName('—')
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
    expect(get).toHaveBeenCalledWith(`${path}/history`, {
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
