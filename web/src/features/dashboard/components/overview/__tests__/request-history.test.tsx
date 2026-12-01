import { fireEvent, render, screen, cleanup } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { RequestHistory } from '../request-history'

afterEach(cleanup)

it('keeps all 24 empty hours visible without claiming availability', () => {
  render(<RequestHistory end={86400} points={null} />)
  const hours = screen.getAllByRole('button')
  expect(screen.getByText('No hourly request data')).toBeVisible()
  expect(hours).toHaveLength(24)
  hours.forEach((hour) => {
    expect(hour).toHaveClass('history-bar', 'unknown')
    expect(hour.getAttribute('aria-label')).toContain('No data available')
  })
})

it('distinguishes successful, degraded and failed hours, with private counts only when supplied', () => {
  render(
    <RequestHistory
      end={86400}
      points={[
        { ts: 86400, success_rate: 100 },
        { ts: 82800, success_rate: 80, request_count: 10 },
        { ts: 79200, success_rate: 0, request_count: 2 },
      ]}
    />
  )
  expect(screen.getByRole('button', { name: /100.00%/ })).toHaveClass(
    'operational'
  )
  expect(
    screen.getByRole('button', { name: /80.00% · 10 Requests/ })
  ).toHaveClass('degraded')
  expect(
    screen.getByRole('button', { name: /0.00% · 2 Requests/ })
  ).toHaveClass('outage')
  expect(
    screen.getAllByRole('button', { name: /No data available/ })
  ).toHaveLength(21)
})

it('shows the latest recorded hour and moves through hours with the status board arrow keys', () => {
  render(
    <RequestHistory
      end={87000}
      points={[{ ts: 82800, success_rate: 90, request_count: 10 }]}
    />
  )
  const bars = screen.getAllByRole('button')
  expect(screen.getByText(/90.00%/)).toBeVisible()
  expect(bars.filter((bar) => bar.tabIndex === 0)).toEqual([bars[23]])
  fireEvent.keyDown(bars[23], { key: 'ArrowLeft' })
  expect(bars[22]).toHaveFocus()
  expect(bars[22]).toHaveClass('operational')
  fireEvent.keyDown(bars[22], { key: 'Home' })
  expect(bars[0]).toHaveFocus()
})
