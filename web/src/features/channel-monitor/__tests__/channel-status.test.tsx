import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { DispatchBadge, HealthBadge, SuccessRate } from '../channel-status'

const t = (key: string) => key
const tChinese = (key: string) => (key === 'Excluded' ? '已禁流' : key)

describe('channel health and dispatch', () => {
  it.each([
    [2, 'manual_block'],
    [3, 'automatic_block'],
    [1, 'excluded'],
  ])(
    'shows the excluded state for channel status %s / %s without request samples',
    (channelStatus, dispatchMode) => {
      const { container } = render(
        <HealthBadge
          t={tChinese}
          item={{
            dispatch_mode: dispatchMode,
            paused_models: ['model-a'],
            status: 'idle',
            channel_status: channelStatus,
            total_count: 0,
            success_rate: 0,
          }}
        />
      )

      expect(container.textContent).toBe('已禁流')
    }
  )

  it.each([
    ['request_error_circuit', 0, 'Paused'],
    ['request_error_circuit', 100, 'Paused'],
    ['normal', 0, 'Partially paused'],
    ['health', 100, 'Partially paused'],
  ] as const)(
    'shows paused models for %s even with %s successful samples',
    (mode, total, label) => {
      const { container } = render(
        <HealthBadge
          t={t}
          item={{
            dispatch_mode: mode,
            paused_models: ['model-a', 'model-b'],
            channel_status: 1,
            status: total ? 'green' : 'idle',
            total_count: total,
            success_rate: total ? 100 : 0,
          }}
        />
      )
      expect(container.textContent).toBe(label)
      expect(screen.getByRole('button', { name: label })).toBeEnabled()
    }
  )

  it.each(['touch', 'keyboard', 'hover'])(
    'opens paused models with %s without activating the channel row',
    async (input) => {
      const user = userEvent.setup()
      const rowClick = vi.fn()
      const models = ['model-a', 'very-long-model-name-for-narrow-screens']
      render(
        <table>
          <tbody>
            <tr onClick={rowClick}>
              <td>
                <HealthBadge
                  item={{
                    dispatch_mode: 'health',
                    paused_models: models,
                    channel_status: 1,
                    status: 'orange',
                    total_count: 0,
                    success_rate: 0,
                  }}
                  t={t}
                />
              </td>
            </tr>
          </tbody>
        </table>
      )
      const button = screen.getByRole('button', { name: 'Partially paused' })
      if (input === 'keyboard') {
        await user.tab()
        await user.keyboard('{Enter}')
      } else if (input === 'touch') {
        await user.pointer({ keys: '[TouchA]', target: button })
      } else {
        await user.hover(button)
      }
      const popup = await screen.findByRole('dialog', {
        name: 'Paused due to an upstream error',
      })
      expect(
        within(popup)
          .getAllByRole('listitem')
          .map((el) => el.textContent)
      ).toEqual(models)
      if (input !== 'hover') {
        await user.click(within(popup).getByText('model-a'))
      }
      expect(rowClick).not.toHaveBeenCalled()
      await user.keyboard('{Escape}')
      expect(button).toHaveAttribute('aria-expanded', 'false')
    }
  )

  it.each([
    ['rate_limit_429', 'Warning', '429 rate limit'],
    ['manual_fuse', 'Abnormal', 'Manual fuse'],
    ['matched_block', 'Abnormal', 'Matched block'],
    ['balance_insufficient', 'Abnormal', 'Insufficient balance'],
    ['slow_block', 'Abnormal', 'Slow block'],
    ['standby_blocked', 'Abnormal', 'Standby blocked'],
    ['excluded', 'Excluded', 'Excluded'],
    ['manual_block', 'Excluded', 'Manual block'],
    ['automatic_block', 'Excluded', 'Automatic block'],
    ['empty_circuit', 'Abnormal', 'Empty response'],
  ])('prioritizes %s over a partial model pause', (mode, health, dispatch) => {
    const item = {
      dispatch_mode: mode,
      dispatch_mode_label: dispatch,
      paused_models: ['model-a'],
      channel_status: 1,
      status: 'idle',
      total_count: 0,
      success_rate: 0,
    }
    const { container, rerender } = render(<HealthBadge t={t} item={item} />)
    expect(container.textContent).toBe(health)
    rerender(<DispatchBadge t={t} item={item} />)
    expect(container.textContent).toBe(dispatch)
  })

  it.each([
    ['request_error_circuit', 'Paused'],
    ['health', 'Partially paused'],
    ['cold_start', 'Partially paused'],
  ])(
    'shows the affected models in dispatch details for %s',
    async (mode, label) => {
      const user = userEvent.setup()
      const { container } = render(
        <DispatchBadge
          item={{
            dispatch_mode: mode,
            dispatch_mode_label: 'Server label',
            paused_models: ['model-a', 'model-b'],
          }}
          t={t}
        />
      )
      expect(container.textContent).toBe(label)
      await user.click(screen.getByRole('button', { name: label }))
      expect(await screen.findByText('model-a')).toBeVisible()
      expect(screen.getByText('model-b')).toBeVisible()
    }
  )

  it.each([
    ['normal', 'green', 100, 'Excellent'],
    ['request_error_circuit', 'red', 0, 'Paused'],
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
    ['request_error_circuit', 'Paused'],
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
