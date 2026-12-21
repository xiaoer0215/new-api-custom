import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'

import { type PlotSeries, UsagePlot } from '../usage-plot'

const points = [
  {
    timestamp: new Date(2026, 0, 4, 23).getTime() / 1000,
    tokens: 50,
    requests: 3,
    credits: 120,
    input: 40,
    output: 10,
  },
  {
    timestamp: new Date(2026, 0, 5, 0).getTime() / 1000,
    tokens: 30,
    requests: 2,
    credits: 80,
    input: 25,
    output: 5,
  },
]
const series: PlotSeries[] = [
  { key: 'tokens', name: 'Tokens', color: '#1969ea' },
  { key: 'requests', name: 'Requests', color: '#059681' },
  { key: 'credits', name: 'Credits', color: '#8056db' },
]

beforeEach(() => {
  // jsdom has no layout. Give the responsive chart a narrow, nonzero viewport.
  vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 320, 220)
  )
})

test('hourly ticks tilt up and keep both dates across midnight, then return to horizontal daily labels', async () => {
  const { rerender } = render(
    <UsagePlot hourly points={points} series={series} />
  )
  const chart = within(screen.getByRole('group', { name: 'Usage trend' }))
  for (const label of ['01/04 23:00', '01/05 00:00']) {
    const tick = await chart.findByText(label)
    expect(tick.closest('text')).toHaveAttribute(
      'transform',
      expect.stringMatching(/rotate\(-\d+/)
    )
  }
  rerender(<UsagePlot points={points} series={series} />)
  for (const label of ['01/04', '01/05']) {
    const tick = await chart.findByText(label)
    expect(tick.closest('text')).not.toHaveAttribute('transform')
  }
})

test('each combined trend has a separate translucent fill in its own line color', async () => {
  render(<UsagePlot points={points} series={series} />)
  const chart = screen.getByRole('group', { name: 'Usage trend' })
  await within(chart).findByText('01/04')
  const areas = chart.querySelectorAll('path[fill^="url(#"]')
  expect(areas).toHaveLength(series.length)
  const colors = Array.from(areas, (area) => {
    const id = area.getAttribute('fill')?.slice(5, -1)
    const stops = chart.querySelectorAll(`linearGradient[id="${id}"] stop`)
    const opacity = Number(stops[0].getAttribute('stop-opacity'))
    expect(opacity).toBeGreaterThan(0)
    expect(opacity).toBeLessThan(1)
    expect(Number(stops[1].getAttribute('stop-opacity'))).toBeLessThan(opacity)
    return stops[0].getAttribute('stop-color')
  })
  expect(colors).toEqual(expect.arrayContaining(series.map((s) => s.color)))
})
