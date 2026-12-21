import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  asSiteAccount,
  type UpstreamAccount,
} from '@/features/operations/upstream-data'

import { BalanceSort } from '../balance-sort'
import {
  isMonitorBalanceEligible,
  sortMonitorChannelsByBalance,
} from '../monitor-balance'
import { getPageRows } from '../pagination'

const rows = [{ channel_id: 3 }, { channel_id: 2 }, { channel_id: 1 }]
const accounts = new Map<number, UpstreamAccount>(
  [
    { id: 1, amount: -2 },
    { id: 2, amount: 19.9999 },
    { id: 3, amount: 20 },
  ].map(({ id, amount }) => [
    id,
    {
      ...asSiteAccount({ id, name: `Channel ${id}`, kind: 'newapi' }),
      amount,
      status: 'ok',
      read_at: 100,
    },
  ])
)

describe('channel balance sorting', () => {
  it.each([
    { channel_status: 2 },
    { channel_status: 3 },
    { dispatch_mode: 'manual_block' },
    { dispatch_mode: 'automatic_block' },
    { dispatch_mode: 'excluded' },
    { dispatch_mode: 'request_error_circuit' },
    { dispatch_mode: 'matched_block' },
    { dispatch_mode: 'balance_insufficient' },
    { dispatch_mode: 'rate_limit_429' },
    { manual_fused: true },
  ])('excludes disabled or blocked channels from balances', (row) => {
    expect(isMonitorBalanceEligible({ channel_id: 1, ...row })).toBe(false)
  })

  it.each([
    ['asc', [1, 2, 3]],
    ['desc', [2, 1, 3]],
  ] as const)(
    'keeps partially paused channels in %s balance order and fully paused ones last',
    (direction, expected) => {
      const channels = [
        {
          channel_id: 3,
          dispatch_mode: 'request_error_circuit',
          paused_models: ['model-a'],
        },
        { channel_id: 2, dispatch_mode: 'normal', paused_models: ['model-a'] },
        { channel_id: 1, dispatch_mode: 'normal' },
      ]
      expect(
        sortMonitorChannelsByBalance(channels, accounts, direction).map(
          (row) => row.channel_id
        )
      ).toEqual(expected)
    }
  )

  it('keeps an enabled, normally dispatched channel eligible for balances', () => {
    expect(
      isMonitorBalanceEligible({
        channel_id: 1,
        channel_status: 1,
        dispatch_mode: 'normal',
        config_priority: 100,
        effective_priority: 100,
      })
    ).toBe(true)
  })

  it.each([
    ['asc', [1, 2, 3]],
    ['desc', [3, 2, 1]],
    ['default', [3, 2, 1]],
  ] as const)(
    'sorts all rows in %s order before pagination',
    (direction, ids) => {
      const sorted = sortMonitorChannelsByBalance(rows, accounts, direction)

      expect(sorted.map((row) => row.channel_id)).toEqual(ids)
      expect(getPageRows(sorted, 1, 2).map((row) => row.channel_id)).toEqual(
        ids.slice(0, 2)
      )
      expect(rows.map((row) => row.channel_id)).toEqual([3, 2, 1])
    }
  )

  it.each(['asc', 'desc'] as const)(
    'keeps unavailable and unlimited balances after numeric balances in %s order',
    (direction) => {
      const unavailable = [
        { id: 4, status: 'failed', amount: 200 },
        { id: 5, unlimited: true, amount: 200 },
        { id: 6, amount: Number.NaN },
        { id: 7, amount: null },
        { id: 8, read_at: 0, amount: 200 },
      ]
      const mixed = new Map(accounts)
      for (const account of unavailable) {
        mixed.set(account.id, {
          ...asSiteAccount({ id: account.id, name: '', kind: 'newapi' }),
          read_at: 100,
          status: 'ok',
          ...account,
        })
      }
      const input = [
        ...unavailable.map((account) => ({ channel_id: account.id })),
        ...rows,
        { channel_id: 9 },
      ]

      const sorted = sortMonitorChannelsByBalance(input, mixed, direction)

      expect(sorted.slice(3).map((row) => row.channel_id)).toEqual([
        4, 5, 6, 7, 8, 9,
      ])
    }
  )

  it('keeps disabled and blocked rows after eligible balances in both directions', () => {
    const mixed = [
      { channel_id: 4, channel_status: 2 },
      { channel_id: 3 },
      { channel_id: 5, dispatch_mode: 'excluded' },
      { channel_id: 1 },
    ]

    expect(
      sortMonitorChannelsByBalance(mixed, accounts, 'desc').map(
        (row) => row.channel_id
      )
    ).toEqual([3, 1, 4, 5])
    expect(
      sortMonitorChannelsByBalance(mixed, accounts, 'asc').map(
        (row) => row.channel_id
      )
    ).toEqual([1, 3, 4, 5])
  })

  it('keeps tied balances in default order and compares precise amounts', () => {
    const precise = new Map(accounts)
    const original = precise.get(2)
    if (!original) throw new Error('Account fixture is missing')
    precise.set(2, { ...original, amount: 20.00001 })
    precise.set(1, { ...original, id: 1, amount: 20 })

    expect(
      sortMonitorChannelsByBalance(rows, precise, 'desc').map(
        (row) => row.channel_id
      )
    ).toEqual([2, 3, 1])
  })

  it.each([
    ['default', 'Descending', 'desc'],
    ['desc', 'Ascending', 'asc'],
    ['desc', 'Default', 'default'],
  ] as const)(
    'selects %s to %s through the balance menu',
    async (current, label, value) => {
      const user = userEvent.setup()
      const change = vi.fn()
      render(<BalanceSort value={current} onChange={change} />)

      await user.click(screen.getByRole('button', { name: 'Sort · Balance' }))
      expect(
        screen.getByRole('menuitemradio', {
          name: current === 'desc' ? 'Descending' : 'Default',
        })
      ).toHaveAttribute('aria-checked', 'true')
      await user.click(screen.getByRole('menuitemradio', { name: label }))
      expect(change).toHaveBeenCalledExactlyOnceWith(value)
    }
  )
})
