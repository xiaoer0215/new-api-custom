import { fireEvent, render, screen, within } from '@testing-library/react'
import { assert, describe, expect, it, vi } from 'vitest'

import type { Entry } from '../api'
import { monthStart, periods, report } from '../ledger'
import { MarginSummary } from '../summary'

const now = monthStart('2026-02') + 86400
const call: Entry = {
  id: 1,
  created_at: now,
  user_id: 1,
  channel_id: 2,
  model: 'model',
  group: 'default',
  channel_name: 'Example',
  price: 7,
  cost: 3,
  commission: 1,
  source: 'bill',
  portions: [],
}

describe('cost equation', () => {
  it('places all four amounts and projections together and switches the basis independently', () => {
    const data = report({ items: [call], earliest: 0 }, periods(now)[1])
    const change = vi.fn()
    const { rerender } = render(
      <MarginSummary data={data} search={{}} change={change} />
    )
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'User spend',
      'Upstream cost',
      'Affiliate allocation',
      'Margin after affiliate allocation',
    ])
    const result = screen.getByRole('heading', {
      name: 'Margin after affiliate allocation',
    }).parentElement
    assert(result)
    expect(within(result).getByText('$3.00')).toBeVisible()
    expect(within(result).getByText('$12.00')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Per day' }))
    expect(change).toHaveBeenCalledWith({ basis: 'daily' })
    rerender(
      <MarginSummary data={data} search={{ basis: 'daily' }} change={change} />
    )
    expect(within(result).getByText('$0.43')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Period comparison' }))
    expect(change).toHaveBeenCalledWith({ panel: 'compare' })
  })

  it('shows known spend, leaves unknown costs blank and reports the pending count', () => {
    const data = report(
      { items: [{ ...call, cost: null, source: 'unknown' }], earliest: 0 },
      periods(now)[0]
    )
    render(<MarginSummary data={data} search={{}} change={vi.fn()} />)
    expect(screen.getByText('$7.00')).toBeVisible()
    expect(screen.getByText(/reconciled.*pending/)).toBeVisible()
    expect(screen.getByText('Pending reconciliation')).toBeVisible()
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument()
  })
})
