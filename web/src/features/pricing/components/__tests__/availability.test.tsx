import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Availability } from '../availability'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('catalog availability', () => {
  it.each([
    [100, '--status-good'],
    [85, '--status-caution'],
    [0, '--status-error'],
  ] as const)(
    'shows %s%% through idle hours with the original color and a separate label',
    (rate, color) => {
      const now = Date.UTC(2026, 11, 17, 9)
      vi.spyOn(Date, 'now').mockReturnValue(now)
      const { container } = render(
        <Availability
          showBars
          metric={{
            model_name: 'example',
            avg_latency_ms: 1200,
            avg_tps: 42,
            request_count: 7,
            success_rate: rate,
            recent_success_series: [
              { ts: now / 1000 - 2 * 3600, success_rate: rate },
            ],
          }}
        />
      )
      const bars = [...container.querySelectorAll('rect')]
      const percent = `${rate.toFixed(2)}%`
      expect(screen.getByText(percent, { selector: 'span' })).toBeVisible()
      expect(bars.at(-4)).toHaveTextContent('No requests')
      expect(bars.at(-4)).toHaveClass('fill-border')
      expect(bars.at(-3)?.textContent).toBe(percent)
      for (const bar of bars.slice(-3)) {
        expect(bar).toHaveClass(`fill-(${color})`)
      }
      expect(bars.at(-1)).toHaveTextContent(`Last recorded rate · ${percent}`)
    }
  )

  it('leaves a model without history empty', () => {
    const { container } = render(<Availability showBars />)
    expect(screen.getByText('No data')).toBeVisible()
    expect(container.querySelectorAll('rect:not(.fill-border)')).toHaveLength(0)
  })
})
