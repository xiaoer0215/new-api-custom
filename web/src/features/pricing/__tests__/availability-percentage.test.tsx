import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { Availability } from '../components/availability'

const hour = 3600
const now = Math.floor(Date.now() / 1000)
const idle = {
  model_name: 'example',
  avg_latency_ms: 0,
  avg_tps: 0,
  request_count: 0,
  success_rate: 0,
}

it.each([0, 83.33, 100])(
  'shows the last active hour’s %s%% after 30 idle hours',
  (rate) => {
    const metric = {
      ...idle,
      recent_success_series: [
        { ts: now - 45 * hour, success_rate: 75 },
        { ts: now - 30 * hour, success_rate: rate },
      ],
    }
    render(<Availability metric={metric} showBars />)
    expect(
      screen.getByText(rate.toFixed(2) + '%', { selector: 'span' })
    ).toBeVisible()
  }
)

it('prefers the 24-hour rate when there are requests and reports missing history otherwise', () => {
  const metric = {
    ...idle,
    request_count: 10,
    success_rate: 90,
    recent_success_series: [{ ts: now, success_rate: 100 }],
  }
  const view = render(<Availability metric={metric} showBars />)
  expect(screen.getByText('90.00%')).toBeVisible()
  view.rerender(<Availability metric={idle} showBars />)
  expect(screen.getByText('No data')).toBeVisible()
})
