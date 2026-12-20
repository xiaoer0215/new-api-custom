import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { asSiteAccount } from '@/features/operations/upstream-data'

import { formatMonitorBalance } from '../monitor-balance'
import { ChannelBalance } from '../monitor-overview'

const account = {
  ...asSiteAccount({ id: 42, name: 'Test', kind: 'openai' }),
  amount: 12.25,
  read_at: 1695176000,
  status: 'ok',
}

describe('channel monitor balance', () => {
  it.each([
    [20, 'success', 'bg-green-100', 'text-green-800'],
    [41.9562, 'success', 'bg-green-100', 'text-green-800'],
    [19.9999, 'warning', 'bg-orange-100', 'text-orange-800'],
    [10, 'warning', 'bg-orange-100', 'text-orange-800'],
    [9.9999, 'destructive', 'bg-red-100', 'text-red-800'],
    [0, 'destructive', 'bg-red-100', 'text-red-800'],
    [-0.01, 'destructive', 'bg-red-100', 'text-red-800'],
  ] as const)(
    'shows %s as a %s balance badge with a fixed semantic color',
    (amount, variant, background, color) => {
      render(<ChannelBalance account={{ ...account, amount }} />)

      const amountLabel = screen.getByText(
        formatMonitorBalance(amount, 'USD', 'en')
      )
      const badge = amountLabel.closest('[data-slot="badge"]')
      expect(badge).toHaveAttribute('data-variant', variant)
      expect(badge).toHaveClass(background, color)
      expect(badge).not.toHaveClass('text-primary')
    }
  )

  it('keeps the full balance and timestamp available when the badge abbreviates a value', () => {
    render(
      <ChannelBalance
        account={{ ...account, amount: 12345.6789, unit: 'CNY' }}
      />
    )

    const label = screen.getByText('12.3K CNY')
    const details = label.closest('[title]')
    expect(details?.getAttribute('title')).toContain('12,345.6789 CNY')
    expect(details?.getAttribute('title')).toContain('Balance updated')
  })

  it.each([
    ['failed', { status: 'failed' }, 'Failed'],
    ['unlimited', { unlimited: true }, 'Unlimited'],
    ['pending', { status: 'pending', read_at: 0 }, 'Pending'],
    ['unsupported', { status: 'unsupported' }, '—'],
    ['missing', { amount: null }, '—'],
    ['invalid', { amount: Number.NaN }, '—'],
  ])(
    'keeps a %s balance distinct from a numeric amount',
    (_state, overrides, label) => {
      render(<ChannelBalance account={{ ...account, ...overrides }} />)

      expect(screen.getByText(label)).toBeInTheDocument()
      expect(screen.queryByText('$12.25')).toBeNull()
    }
  )

  it('keeps the stale warning separate from the numeric balance badge', () => {
    render(<ChannelBalance account={{ ...account, status: 'stale' }} />)

    const amountBadge = screen
      .getByText('$12.25')
      .closest('[data-slot="badge"]')
    const staleBadge = screen.getByText('Stale').closest('[data-slot="badge"]')
    expect(amountBadge).toHaveAttribute('data-variant', 'warning')
    expect(staleBadge).not.toBe(amountBadge)
    expect(amountBadge).not.toContainElement(staleBadge as HTMLElement)
  })

  it.each([
    [999.5, '$999.50'],
    [1000, '$1K'],
    [12345, '$12.3K'],
    [999999, '$1M'],
    [99999994.9266, '$100M'],
    [1200000065.1453, '$1.2B'],
  ] as const)(
    'abbreviates %s without rolling into a four-digit mantissa',
    (value, label) => {
      expect(formatMonitorBalance(value, 'USD', 'en')).toBe(label)
    }
  )

  it('keeps request age independent of the balance read time and uses days after 24 hours', () => {
    const at = Math.floor(Date.now() / 1000)
    const view = render(
      <ChannelBalance account={account} lastRequestAt={at - 3600 * 23} />
    )
    expect(screen.getByText(/23 hours ago/)).toBeVisible()
    view.rerender(
      <ChannelBalance account={account} lastRequestAt={at - 86400 * 402} />
    )
    expect(screen.getByText(/402 days ago/)).toBeVisible()
    view.rerender(<ChannelBalance account={account} lastRequestAt={0} />)
    expect(screen.queryByText(/Last request/)).toBeNull()
  })

  it('shows the saved amount without offering a write action to read-only viewers', () => {
    render(<ChannelBalance account={account} />)
    expect(screen.getByText('$12.25')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('updates only the chosen channel and prevents duplicate clicks while pending', async () => {
    const user = userEvent.setup()
    let done!: () => void
    const refresh = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          done = resolve
        })
    )
    render(
      <ChannelBalance
        account={{ ...account, status: 'failed' }}
        onRefresh={refresh}
      />
    )
    const button = screen.getByRole('button')
    await user.click(button)
    expect(refresh).toHaveBeenCalledWith(42)
    expect(button).toBeDisabled()
    done()
    await waitFor(() => expect(button).toBeEnabled())
  })
})
