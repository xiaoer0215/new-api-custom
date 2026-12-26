import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Entry } from '../api'
import { MarginCharts } from '../charts'
import { periods, report } from '../ledger'

const today = periods(Date.parse('2026-12-25T19:00:00+08:00') / 1000)[0]
const entry: Entry = {
  id: 1,
  created_at: today.start + 3600,
  user_id: 1,
  channel_id: 1,
  channel_name: 'Example',
  group: 'default',
  model: 'example',
  price: 40,
  cost: 17,
  commission: 3,
  source: 'bill',
  portions: [
    {
      batch: 'a',
      kind: 'first',
      commission: 2,
      amount: 20,
      credit: 20,
      remaining: 0,
      rate: 10,
    },
    {
      batch: 'b',
      kind: 'repeat',
      commission: 1,
      amount: 20,
      credit: 30,
      remaining: 10,
      rate: 5,
    },
  ],
}
const pending: Entry = {
  ...entry,
  id: 2,
  created_at: today.start + 7200,
  cost: null,
  source: 'unknown',
}
const data = report({ items: [entry, pending], earliest: 0 }, today)

describe('cost report charts', () => {
  it('preserves precise dollars above one cent when a commission is missing', () => {
    const testData = report(
      {
        items: [{ ...entry, cost: 0.0107682, commission: null, portions: [] }],
        earliest: 0,
      },
      today
    )
    render(<MarginCharts data={testData} search={{}} change={vi.fn()} />)
    fireEvent.focus(screen.getByRole('button', { name: /^00:00/ }))
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip).toHaveTextContent('$0.0107682')
    expect(tooltip).toHaveTextContent('Pending reconciliation')
    expect(tooltip).not.toHaveTextContent('Affiliate allocation')
  })

  it('distinguishes batched costs from missing upstream costs in source filters', () => {
    const rows = [1, 2].map((id): Entry => ({
      ...pending,
      id,
      cost_batch: { first_id: 1, last_id: 2, calls: 2, cost: 0.5 },
    }))
    const change = vi.fn()
    render(
      <MarginCharts
        data={report({ items: rows, earliest: 0 }, today)}
        search={{ pane: 'source' }}
        change={change}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Batch cost 2 100/ }))
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'batch' })
    )
    expect(
      screen.getByRole('button', { name: /Pending reconciliation 0/ })
    ).toBeVisible()
  })
  it('shows the two recharge allocations and combined cost for reconciled calls only', () => {
    render(<MarginCharts data={data} search={{}} change={vi.fn()} />)
    expect(
      screen.getByText('Initial allocation').parentElement
    ).toHaveTextContent('$2.00')
    expect(
      screen.getByText('Repeat allocation').parentElement
    ).toHaveTextContent('$1.00')
    expect(
      screen.getByText('Reconciled total cost').parentElement
    ).toHaveTextContent('$20.00')
  })

  it('keeps missing costs out of the trend, with an accessible dismissible tooltip', () => {
    render(<MarginCharts data={data} search={{}} change={vi.fn()} />)
    const first = screen.getByRole('button', { name: /00:00 .*\$40\.00/ })
    fireEvent.focus(first)
    expect(screen.getByRole('tooltip')).toHaveTextContent('$17.00')
    fireEvent.keyDown(first, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: /02:00 .*Pending reconciliation/ })
    )
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('$0.00')
  })

  it('does not present an all-pending period as zero cost', () => {
    const incomplete = report({ items: [pending], earliest: 0 }, today)
    render(<MarginCharts data={incomplete} search={{}} change={vi.fn()} />)
    expect(screen.getByText('Pending reconciliation')).toBeVisible()
    expect(
      screen.getByText('Reconciled total cost').parentElement
    ).toHaveTextContent('—')
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument()
    const spend = screen.getByRole('button', {
      name: /02:00 .*User spend \$40\.00/,
    })
    fireEvent.focus(spend)
    expect(screen.getByRole('tooltip')).toHaveTextContent('$40.00')
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('Upstream cost')
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'Affiliate allocation'
    )
  })

  it('draws spend alone when both the bill and allocation are missing', () => {
    const incomplete = report(
      { items: [{ ...pending, commission: null, portions: [] }], earliest: 0 },
      today
    )
    render(<MarginCharts data={incomplete} search={{}} change={vi.fn()} />)
    fireEvent.focus(screen.getByRole('button', { name: /02:00 .*User spend/ }))
    expect(screen.getByRole('tooltip')).toHaveTextContent('$40.00')
    expect(screen.getByRole('tooltip')).not.toHaveTextContent(
      'Affiliate allocation'
    )
    expect(
      screen.getByText('Initial allocation').parentElement
    ).toHaveTextContent('—')
  })

  it('navigates time buckets with the keyboard and preserves sub-cent costs', () => {
    const small = report(
      { items: [{ ...entry, cost: 0.000102 }], earliest: 0 },
      today
    )
    render(<MarginCharts data={small} search={{}} change={vi.fn()} />)
    const first = screen.getByRole('button', { name: /00:00 .*\$0\.000102/ })
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(screen.getByRole('tooltip')).toHaveTextContent('02:00')
    fireEvent.keyDown(screen.getByRole('button', { name: /^02:00/ }), {
      key: 'ArrowLeft',
    })
    expect(first).toHaveFocus()
    expect(screen.getByRole('tooltip')).toHaveTextContent('$0.000102')
  })

  it('counts all requests by source and clears conflicting detail filters on selection', () => {
    const change = vi.fn()
    render(
      <MarginCharts
        data={data}
        search={{ pane: 'source', page: 2, affiliate: true, loss: true }}
        change={change}
      />
    )
    const source = screen.getByRole('button', {
      name: /Pending reconciliation 1 50/,
    })
    fireEvent.click(source)
    expect(change).toHaveBeenCalledWith({
      source: 'unknown',
      affiliate: undefined,
      loss: undefined,
      page: undefined,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Affiliate breakdown' }))
    expect(change).toHaveBeenLastCalledWith({
      pane: 'split',
      source: undefined,
      page: undefined,
    })
  })
})
