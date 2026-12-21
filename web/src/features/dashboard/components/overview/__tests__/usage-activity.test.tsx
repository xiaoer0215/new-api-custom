import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { UsageActivity, type ActivityDay } from '../usage-activity'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 0, 10, 12))
})

afterEach(() => {
  vi.useRealTimers()
})

function day(date: number, requests: number): ActivityDay {
  return {
    timestamp: new Date(2026, 0, date).getTime() / 1000,
    requests,
    input: requests * 80,
    output: requests * 20,
    tokens: requests * 100,
    credits: requests * 3,
  }
}

it('shows no dates or fabricated totals if activity is unavailable', () => {
  render(<UsageActivity days={[]} metric='tokens' onSelect={vi.fn()} />)
  expect(screen.getByText('No data available')).toBeVisible()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

it('keeps older aggregates readable and lets only the latest 90 local dates open logs', () => {
  vi.setSystemTime(new Date(2026, 2, 31, 23, 59))
  const select = vi.fn()
  const days = [day(0, 8), day(1, 2)]
  render(
    <UsageActivity
      days={days}
      logRangeDays={365}
      metric='requests'
      onSelect={select}
    />
  )
  expect(screen.getByText(/last 90 days only/)).toBeVisible()
  const expired = screen.getByRole('button', { name: /8 Requests/ })
  const retained = screen.getByRole('button', { name: /2 Requests/ })
  expect(expired).toHaveAttribute('aria-disabled', 'true')
  expect(expired).toHaveAccessibleName(/last 90 days only/)
  fireEvent.keyDown(retained, { key: 'ArrowLeft' })
  expect(expired).toHaveFocus()
  expect(screen.getByRole('tooltip')).toHaveTextContent('800 Tokens')
  expect(screen.getByRole('tooltip')).toHaveTextContent(/last 90 days only/)
  fireEvent.click(expired)
  expect(select).not.toHaveBeenCalled()
  fireEvent.mouseEnter(retained)
  expect(screen.getByRole('tooltip')).toHaveTextContent(/Select a day/)
  fireEvent.click(retained)
  expect(select).toHaveBeenCalledWith(days[1].timestamp)
  expect(screen.getAllByRole('definition').at(-1)).toHaveTextContent('10')
})

it('honours a shorter log window and checks midnight again before opening a day', () => {
  const select = vi.fn()
  const days = [day(7, 1), day(8, 2), day(9, 3), day(10, 4)]
  render(
    <UsageActivity
      days={days}
      logRangeDays={3}
      metric='credits'
      onSelect={select}
    />
  )
  const oldest = screen.getByRole('button', { name: /2 Requests/ })
  expect(screen.getByRole('button', { name: /1 Requests/ })).toHaveAttribute(
    'aria-disabled',
    'true'
  )
  expect(screen.getByText(/last 3 days only/)).toBeVisible()
  fireEvent.click(oldest)
  expect(select).toHaveBeenCalledWith(days[1].timestamp)
  vi.setSystemTime(new Date(2026, 0, 11))
  fireEvent.click(oldest)
  expect(select).toHaveBeenCalledTimes(1)
})

it('keeps a single idle day selectable and explains the zero daily average', () => {
  const select = vi.fn()
  const idle = day(1, 0)
  render(<UsageActivity days={[idle]} metric='tokens' onSelect={select} />)
  const help = screen.getByRole('button', { name: 'API activity' })
  expect(help).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(help)
  expect(help).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByText(/The daily average includes all days/)).toBeVisible()
  expect(screen.getAllByRole('definition').map((el) => el.textContent)).toEqual(
    ['0 days', '0 days', '0', '0']
  )
  fireEvent.click(screen.getByRole('button', { name: /0 Requests/ }))
  expect(select).toHaveBeenCalledWith(idle.timestamp)
})

it('counts active days by requests, resets streaks on idle days and includes idle days in averages', () => {
  const days = [day(1, 2), day(2, 0), { ...day(3, 1), tokens: 0 }]
  const { rerender } = render(
    <UsageActivity days={days} metric='requests' onSelect={vi.fn()} />
  )
  const values = () =>
    screen.getAllByRole('definition').map((el) => el.textContent)
  expect(values()).toEqual(['2 days', '1 day', '1', '3'])
  rerender(
    <UsageActivity
      days={[...days, day(4, 0)]}
      metric='tokens'
      onSelect={vi.fn()}
    />
  )
  expect(values()).toEqual(['2 days', '0 days', '50', '200'])
})

it('shows date details and opens the selected local day, including a day with no usage', () => {
  const select = vi.fn()
  const days = [day(1, 0), day(2, 3)]
  render(<UsageActivity days={days} metric='tokens' onSelect={select} />)
  const active = screen.getByRole('button', { name: /300 Tokens/ })
  fireEvent.mouseEnter(active)
  expect(screen.getByRole('tooltip')).toHaveTextContent('9 Credits')
  fireEvent.mouseLeave(active)
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /0 Requests/ }))
  expect(select).toHaveBeenCalledWith(days[0].timestamp)
})

it('moves by one day horizontally for short periods', () => {
  const days = Array.from({ length: 7 }, (_, i) => day(i + 1, 1))
  render(<UsageActivity days={days} metric='tokens' onSelect={vi.fn()} />)
  const buttons = within(
    screen.getByRole('group', { name: 'Usage logs' })
  ).getAllByRole('button')
  fireEvent.keyDown(buttons[6], { key: 'ArrowLeft' })
  expect(buttons[5]).toHaveFocus()
  fireEvent.keyDown(buttons[5], { key: 'ArrowRight' })
  expect(buttons[6]).toHaveFocus()
})

it('keeps a single tab stop and moves by week or day across the year boundary', () => {
  const days = Array.from({ length: 9 }, (_, i) => day(i - 4, i))
  render(<UsageActivity days={days} metric='credits' onSelect={vi.fn()} />)
  const buttons = within(
    screen.getByRole('group', { name: 'Usage logs' })
  ).getAllByRole('button')
  expect(buttons.filter((el) => el.tabIndex === 0)).toEqual([buttons[8]])
  fireEvent.keyDown(buttons[8], { key: 'ArrowLeft' })
  expect(buttons[1]).toHaveFocus()
  expect(screen.getByRole('tooltip')).toHaveTextContent('3 Credits')
  fireEvent.keyDown(buttons[1], { key: 'ArrowUp' })
  expect(buttons[0]).toHaveFocus()
  fireEvent.keyDown(buttons[0], { key: 'End' })
  expect(buttons[8]).toHaveFocus()
  fireEvent.keyDown(buttons[8], { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
})
