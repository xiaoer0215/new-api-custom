import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { Entry } from '../api'
import { MonthPicker, PeriodComparison } from '../calendar'
import { monthStart, periods, report } from '../ledger'

describe('MonthPicker', () => {
  it('limits months to the available local calendar range across a year change', async () => {
    const user = userEvent.setup()
    const choose = vi.fn()
    render(
      <MonthPicker
        current='2026-02'
        earliest={monthStart('2025-12')}
        choose={choose}
      />
    )

    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled()
    const trigger = screen.getByRole('button', { name: 'Select month' })
    await user.click(trigger)
    const picker = within(await screen.findByRole('dialog'))
    expect(
      picker.getByRole('button', { name: 'February 2026' })
    ).toHaveAttribute('aria-current', 'date')
    expect(picker.getByRole('button', { name: 'March 2026' })).toBeDisabled()
    await user.click(picker.getByRole('button', { name: 'Previous year' }))
    expect(picker.getByRole('button', { name: 'Previous year' })).toBeDisabled()
    expect(picker.getByRole('button', { name: 'November 2025' })).toBeDisabled()
    await user.click(picker.getByRole('button', { name: 'December 2025' }))
    expect(choose).toHaveBeenCalledWith('2025-12')
    await waitFor(() =>
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
    )
  })

  it('respects the selected month and allows returning to the current month', async () => {
    const user = userEvent.setup()
    const choose = vi.fn()
    render(
      <MonthPicker
        current='2026-02'
        selected='2025-12'
        earliest={monthStart('2025-12')}
        choose={choose}
      />
    )
    expect(
      screen.getByRole('button', { name: 'Previous month' })
    ).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(choose).toHaveBeenCalledWith('2026-01')
    await user.click(screen.getByRole('button', { name: /Select month/ }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(
      dialog.getByRole('button', { name: 'December 2025', pressed: true })
    ).toBeEnabled()
    await user.click(
      dialog.getByRole('button', { name: 'Back to current month' })
    )
    expect(choose).toHaveBeenCalledWith('2026-02')
  })

  it('keeps the current month available when no earlier ledger exists', async () => {
    const user = userEvent.setup()
    const choose = vi.fn()
    render(<MonthPicker current='2026-02' earliest={0} choose={choose} />)
    expect(
      screen.getByRole('button', { name: 'Previous month' })
    ).toBeDisabled()
    const trigger = screen.getByRole('button', { name: 'Select month' })
    trigger.focus()
    await user.keyboard('{Enter}')
    const picker = within(await screen.findByRole('dialog'))
    expect(picker.getByRole('button', { name: 'January 2026' })).toBeDisabled()
    expect(picker.getByRole('button', { name: 'February 2026' })).toBeEnabled()
    expect(picker.queryByText(/1970/)).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(trigger).toHaveFocus())
    expect(choose).not.toHaveBeenCalled()
  })
})

describe('PeriodComparison', () => {
  const entry: Entry = {
    id: 1,
    created_at: monthStart('2024-03') - 1,
    user_id: 5,
    channel_id: 12,
    channel_name: 'Channel',
    model: 'Model',
    group: 'default',
    price: 4,
    cost: 2,
    source: 'bill',
    commission: 1,
    portions: [],
  }
  const windows = periods(entry.created_at, '2024-01').map((span) =>
    report({ items: [entry], earliest: monthStart('2024-02') }, span)
  )

  it('projects the selected metric from unrounded totals using leap-month days', async () => {
    const user = userEvent.setup()
    const choose = vi.fn()
    const pick = vi.fn()
    const onClose = vi.fn()
    render(
      <PeriodComparison
        period={1}
        windows={windows}
        metric='margin'
        choose={choose}
        pick={pick}
        onClose={onClose}
      />
    )
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Period comparison' })
    )
    const week = dialog.getByRole('button', { current: true })
    expect(week).toHaveTextContent('$1.00')
    expect(week).toHaveTextContent('$0.14')
    expect(week).toHaveTextContent('$4.14')
    const incomplete = dialog.getByRole('button', { name: /30 days/i })
    expect(within(incomplete).getAllByText('—')).toHaveLength(2)
    await user.click(dialog.getByRole('button', { name: 'User spend' }))
    expect(pick).toHaveBeenCalledWith('price')
    await user.click(dialog.getByRole('button', { name: /Today/ }))
    expect(choose).toHaveBeenCalledWith(0)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('leaves unknown upstream costs and their projections blank', async () => {
    const unknown: Entry = { ...entry, source: 'unknown', cost: null }
    render(
      <PeriodComparison
        period={0}
        windows={periods(entry.created_at).map((span) =>
          report({ items: [unknown], earliest: monthStart('2024-01') }, span)
        )}
        metric='cost'
        choose={vi.fn()}
        pick={vi.fn()}
        onClose={vi.fn()}
      />
    )
    const dialog = within(await screen.findByRole('dialog'))
    const today = dialog.getByRole('button', { current: true })
    expect(within(today).getAllByText('—')).toHaveLength(3)
    expect(dialog.queryByText(/\$0\.00/)).not.toBeInTheDocument()
    expect(dialog.getByText('Pending reconciliation')).toBeInTheDocument()
  })
})
