import { describe, expect, it } from 'vitest'

import type { SelfSubscriptionData } from '@/features/subscriptions/types'

import { getBalanceNotice } from '../balance-state'

const account: SelfSubscriptionData = {
  billing_preference: 'wallet_first',
  subscriptions: [],
  all_subscriptions: [],
}
const active = {
  subscription: {
    id: 1,
    user_id: 1,
    plan_id: 1,
    status: 'active',
    start_time: 10,
    end_time: 200,
    amount_total: 100,
    amount_used: 50,
  },
}

describe('account funding notice', () => {
  it('does not invent a zero balance before data is available', () => {
    expect(getBalanceNotice({ quota: Number.NaN }, account, 100)).toBeNull()
  })
  it('warns for exhausted wallet and observes the configured low-balance threshold', () => {
    expect(getBalanceNotice({ quota: 0 }, account, 100)).toBe('wallet')
    expect(
      getBalanceNotice(
        { quota: 20, setting: '{"quota_warning_threshold":50}' },
        account,
        100
      )
    ).toBe('wallet')
    expect(
      getBalanceNotice(
        { quota: 50, setting: '{"quota_warning_threshold":50}' },
        account,
        100
      )
    ).toBe('wallet')
    expect(getBalanceNotice({ quota: 1000000 }, account, 100)).toBeNull()
    expect(getBalanceNotice({ quota: 999999 }, account, 100)).toBe('wallet')
    expect(
      getBalanceNotice(
        { quota: 2000000, setting: '{"quota_warning_threshold":2000000}' },
        account,
        100
      )
    ).toBeNull()
    expect(
      getBalanceNotice(
        {
          quota: 20,
          setting:
            '{"quota_warning_threshold":50,"quota_warning_enabled":false}',
        },
        account,
        100
      )
    ).toBeNull()
  })
  it('does not report an account as unfunded when an eligible subscription has allowance', () => {
    expect(
      getBalanceNotice(
        { quota: 0 },
        { ...account, subscriptions: [active] },
        100
      )
    ).toBeNull()
    expect(
      getBalanceNotice(
        { quota: 0 },
        {
          ...account,
          billing_preference: 'wallet_only',
          subscriptions: [active],
        },
        100
      )
    ).toBe('wallet')
  })
  it('warns about subscription-only billing even when the wallet has funds', () => {
    expect(
      getBalanceNotice(
        { quota: 1000 },
        { ...account, billing_preference: 'subscription_only' },
        100
      )
    ).toBe('subscription')
  })
  it('does not count expired, future or fully used subscriptions as available', () => {
    for (const change of [
      { end_time: 100 },
      { start_time: 101 },
      { amount_used: 100 },
      { status: 'cancelled' },
    ]) {
      expect(
        getBalanceNotice(
          { quota: 0 },
          {
            ...account,
            subscriptions: [
              { subscription: { ...active.subscription, ...change } },
            ],
          },
          100
        )
      ).toBe('wallet')
    }
  })
  it('recognizes unlimited subscriptions and ignores corrupt notification settings', () => {
    expect(
      getBalanceNotice(
        { quota: 0 },
        {
          ...account,
          subscriptions: [
            { subscription: { ...active.subscription, amount_total: 0 } },
          ],
        },
        100
      )
    ).toBeNull()
    expect(
      getBalanceNotice({ quota: 10, setting: 'invalid' }, account, 100)
    ).toBe('wallet')
  })
})
