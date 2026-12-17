import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { DispatchBadge, HealthBadge, SuccessRate } from '../channel-status'

const t = (key: string) => key

describe('channel health and dispatch', () => {
  it.each([
    ['normal', 'green', 100, 'Excellent'],
    ['cold_start', 'idle', 0, 'No data'],
    ['cold_start', 'red', 0, 'Abnormal'],
    ['balance_insufficient', 'red', 95, 'Abnormal'],
    ['rate_limit_429', 'green', 100, 'Warning'],
    ['matched_block', 'green', 91, 'Abnormal'],
    ['unrecognized', 'green', 95, 'Normal'],
  ] as const)(
    'reports health for %s / %s without a dispatch label',
    (mode, status, rate, label) => {
      const { container } = render(
        <HealthBadge
          t={t}
          item={{
            dispatch_mode: mode,
            status,
            channel_status: 1,
            total_count: rate ? 100 : 0,
            success_rate: rate,
          }}
        />
      )
      expect(container.textContent).toBe(label)
      expect(container.querySelectorAll('[data-slot="badge"]')).toHaveLength(1)
    }
  )

  it.each([
    ['balance_insufficient', 'Insufficient balance'],
    ['rate_limit_429', '429 rate limit'],
    ['matched_block', 'Matched block'],
    ['unrecognized', '—'],
  ])('keeps %s available in the dispatch detail views', (mode, label) => {
    const { container } = render(
      <DispatchBadge
        item={{ dispatch_mode: mode, dispatch_mode_label: '' }}
        t={t}
      />
    )
    expect(container.textContent).toBe(label)
  })

  it.each([
    [0, 0, '—'],
    [Number.NaN, 5, '—'],
    [0, 5, '0.0%'],
    [102, 10, '100.0%'],
    [92.357, 7, '92.4%'],
  ] as const)(
    'distinguishes %s percent over %s requests from missing samples',
    (value, total, expected) => {
      const { container } = render(<SuccessRate value={value} total={total} />)
      expect(container.textContent).toBe(expected)
    }
  )
})
