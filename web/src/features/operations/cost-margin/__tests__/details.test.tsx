import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { Entry } from '../api'
import { MarginDetails } from '../details'
import { periods, report } from '../ledger'

const today = periods(Date.parse('2026-12-25T12:00:00+08:00') / 1000)[0]
const call: Entry = {
  id: 90,
  created_at: today.start + 3600,
  user_id: 7,
  channel_id: 12,
  channel_name: 'Example',
  group: 'example',
  model: 'example-alpha',
  price: 25,
  cost: 9,
  commission: 2,
  source: 'bill',
  portions: [
    {
      batch: 'A',
      kind: 'first',
      amount: 15,
      rate: 10,
      commission: 1.5,
      credit: 30,
      remaining: 0,
    },
    {
      batch: 'B',
      kind: 'repeat',
      amount: 10,
      rate: 5,
      commission: 0.5,
      credit: 20,
      remaining: 10,
    },
  ],
}
const pending: Entry = {
  ...call,
  id: 91,
  model: 'example-beta',
  commission: null,
  portions: [],
}
const data = report({ items: [pending, call], earliest: 0 }, today)

describe('margin details', () => {
  it('keeps the recorded cost evidence separate from the current channel failure', async () => {
    const item: Entry = {
      ...call,
      cost: null,
      source: 'unknown',
      cost_reason: 'channel_test',
      cost_sampled_at: call.created_at + 10,
      request_id: 'request-314',
      attempt_channels: [3, 12],
      response_status: 'client_gone',
      request_events: [
        {
          id: 89,
          at: call.created_at - 2,
          channel_id: 3,
          kind: 'empty_response',
        },
        {
          id: 92,
          at: call.created_at + 5,
          channel_id: 12,
          kind: 'refund',
          refund: 0.12,
        },
      ],
    }
    const result = report(
      {
        items: [item],
        earliest: 0,
        channelSamples: [
          {
            channel_id: 12,
            channel_name: 'Example',
            status: 'failed',
            http_code: 429,
            checked_at: call.created_at + 60,
            retry_at: call.created_at + 300,
          },
        ],
      },
      today
    )
    render(
      <MarginDetails
        data={result}
        search={{ panel: 'detail', call: 90 }}
        change={vi.fn()}
      />
    )
    const sheet = within(await screen.findByRole('dialog', { name: /ID 7/ }))
    expect(sheet.getByText('Channel test traffic')).toBeVisible()
    expect(sheet.getByText(/Cost sample time/)).toBeVisible()
    expect(sheet.getByText(/request-314/)).toBeVisible()
    expect(sheet.getByText(/#3 → #12/)).toBeVisible()
    expect(sheet.getByText(/Empty upstream response/)).toHaveTextContent(
      'Upstream cost —'
    )
    expect(sheet.getByText('Client disconnected')).toBeVisible()
    expect(sheet.getByText(/Refund.*0.12/)).toBeVisible()
    expect(sheet.getByText('Latest channel check')).toBeVisible()
    expect(sheet.getByText(/HTTP 429/)).toBeVisible()
    expect(sheet.getByText(/Earliest retry/)).toBeVisible()
  })

  it('does not combine all spend with the margin for a subset of calls', () => {
    render(<MarginDetails data={data} search={{}} change={vi.fn()} />)
    const row = within(screen.getByRole('row', { name: /ID 7/ }))
    expect(row.getByText('$25.00')).toBeVisible()
    expect(row.getByText('$9.00')).toBeVisible()
    expect(row.getByText('$14.00')).toBeVisible()
    expect(row.queryByText('$50.00')).toBeNull()
    expect(row.getByText(/1 reconciled.*1 pending/)).toBeVisible()
  })
  it('sorts from the column header and resets pagination on a dimension change', async () => {
    const change = vi.fn()
    const user = userEvent.setup()
    render(<MarginDetails data={data} search={{ page: 4 }} change={change} />)
    const header = screen.getByRole('columnheader', { name: 'User spend' })
    expect(header).toHaveAttribute('aria-sort', 'descending')
    within(header).getByRole('button').focus()
    await user.keyboard('{Enter}')
    expect(change).toHaveBeenCalledWith({
      sort: 'price',
      order: 'asc',
      page: undefined,
    })
    await user.click(screen.getByRole('button', { name: 'By channel' }))
    expect(change).toHaveBeenLastCalledWith({
      dimension: 'channel',
      page: undefined,
    })
  })

  it('keeps incomplete allocations pending and opens the matching call from its row', () => {
    const change = vi.fn()
    render(
      <MarginDetails
        data={data}
        search={{ dimension: 'model' }}
        change={change}
      />
    )
    const row = screen.getByRole('row', { name: /example-beta/ })
    expect(within(row).getAllByText('—')).toHaveLength(4)
    fireEvent.click(within(row).getByRole('button', { name: /Details/ }))
    expect(change).toHaveBeenCalledWith({ panel: 'detail', call: 91 })
  })

  it('keeps the source filter removable when no calls match', () => {
    const change = vi.fn()
    render(
      <MarginDetails data={data} search={{ source: 'delta' }} change={change} />
    )
    expect(screen.getByText('No results found.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(change).toHaveBeenCalledWith({ source: undefined, page: undefined })
  })

  it('restores a later page without adding duplicate rows and lets the user return to page one', () => {
    const change = vi.fn()
    const items = Array.from({ length: 21 }, (_, index) => ({
      ...call,
      id: index + 1,
      user_id: index + 1,
    }))
    render(
      <MarginDetails
        data={report({ items, earliest: 0 }, today)}
        search={{ page: 2 }}
        change={change}
      />
    )
    expect(screen.getByRole('row', { name: /ID 21/ })).toBeVisible()
    expect(screen.queryByRole('row', { name: /ID 20/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }))
    expect(change).toHaveBeenCalledWith({ page: 1 })
  })

  it('restores a call from its URL and lets the user inspect both batches and switch calls', async () => {
    const change = vi.fn()
    const user = userEvent.setup()
    render(
      <MarginDetails
        data={data}
        search={{ panel: 'detail', call: 90, source: 'delta' }}
        change={change}
      />
    )
    const sheet = within(await screen.findByRole('dialog', { name: /ID 7/ }))
    expect(sheet.getByText('Multiple batches')).toBeVisible()
    expect(sheet.getByText('First top-up')).toBeVisible()
    expect(sheet.getByText(/Used this call .*15\.00 × 10%/)).toBeVisible()
    expect(sheet.getByText(/Remaining .*10\.00/)).toBeVisible()
    expect(sheet.getByText('$1.50')).toBeVisible()
    expect(sheet.getByText('$0.50')).toBeVisible()
    expect(sheet.getByText(/Combined cost/)).toHaveTextContent('$11.00')
    await user.click(sheet.getByRole('button', { name: /example-beta/ }))
    expect(change).toHaveBeenCalledWith({ call: 91 }, true)
    await user.keyboard('{Escape}')
    expect(change).toHaveBeenLastCalledWith(
      { panel: undefined, call: undefined },
      true
    )
  })

  it('distinguishes a pending commission from a confirmed zero in the allocation sheet', async () => {
    render(
      <MarginDetails
        data={data}
        search={{ panel: 'detail', call: 91 }}
        change={vi.fn()}
      />
    )
    const sheet = within(await screen.findByRole('dialog'))
    expect(
      sheet.getByText('Combined cost and margin are pending reconciliation.')
    ).toBeVisible()
    expect(
      sheet.queryByText('This call used credits without a referral commission.')
    ).toBeNull()
  })

  it('explains the aggregate upstream cost when an individual call has no split', async () => {
    const batched: Entry = {
      ...pending,
      cost_batch: { first_id: 91, last_id: 91, calls: 1, cost: 0.08 },
    }
    render(
      <MarginDetails
        data={report({ items: [batched], earliest: 0 }, today)}
        search={{ panel: 'detail', call: 91 }}
        change={vi.fn()}
      />
    )
    const sheet = within(await screen.findByRole('dialog'))
    expect(
      sheet.getByText(/Batched upstream cost: \$0\.08 across 1 calls/)
    ).toBeVisible()
    expect(
      sheet.getByText('Combined cost and margin are pending reconciliation.')
    ).toBeVisible()
  })

  it('identifies a shared batch in the individual call sheet', async () => {
    const shared: Entry = {
      ...pending,
      cost: null,
      source: 'unknown',
      cost_batch: {
        id: 8,
        cross_channel: true,
        first_id: 91,
        last_id: 92,
        calls: 2,
        cost: 0.08,
      },
    }
    render(
      <MarginDetails
        data={report({ items: [shared], earliest: 0 }, today)}
        search={{ panel: 'detail', call: 91 }}
        change={vi.fn()}
      />
    )
    const sheet = within(await screen.findByRole('dialog'))
    expect(sheet.getByText(/This batch spans multiple channels/)).toBeVisible()
  })

  it('shows compact summaries with a reachable details action on smaller screens', () => {
    const match = window.matchMedia.bind(window)
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...match(query),
      matches: query.includes('max-width'),
    }))
    const change = vi.fn()
    render(
      <MarginDetails data={data} search={{ affiliate: true }} change={change} />
    )
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText('$14.00')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /Details/ }))
    expect(change).toHaveBeenCalledWith({ panel: 'detail', call: 90 })
  })
})
