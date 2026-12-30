import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it } from 'vitest'

import { MonitorProtectionSettings } from '../monitor-protection-settings'

const initial = {
  priority_strategy: 'stability',
  dynamic_priority_enabled: true,
  dynamic_priority_window_minutes: 5,
  dynamic_priority_min_samples: 50,
  dynamic_priority_min_errors: 8,
  slow_threshold_seconds: 40,
  failure_threshold: 3,
  high_balance_usd: 55,
  balance_insufficient_block_enabled: true,
  balance_insufficient_keywords: ['payment failed', 'balance too low'],
  balance_403_failure_threshold: 3,
  balance_403_failure_window_seconds: 60,
  balance_403_fast_probe_limit: 15,
  rate_limit_429_temporary_block_enabled: false,
}

function Settings() {
  const [value, setValue] = useState(initial)
  return (
    <MonitorProtectionSettings
      value={value}
      onChange={(patch) => setValue((current) => ({ ...current, ...patch }))}
      onKeywordsChange={(text) =>
        setValue((current) => ({
          ...current,
          balance_insufficient_keywords: text.split('\n'),
        }))
      }
    />
  )
}

afterEach(cleanup)

it('keeps 403 and 429 protection independent and preserves the keyword list', async () => {
  const user = userEvent.setup()
  render(<Settings />)
  const protection = within(
    screen.getByRole('region', { name: 'Balance protection' })
  )
  const block = protection.getByRole('switch', {
    name: 'Balance insufficient block',
  })
  const limit = protection.getByRole('switch', { name: /HTTP 429/ })
  const keywords = protection.getByRole('textbox', {
    name: 'Balance insufficient keywords',
  })
  expect(keywords).toHaveValue('payment failed\nbalance too low')
  await user.type(keywords, '{Enter}insufficient')
  await user.click(limit)
  expect(block).toBeChecked()
  expect(limit).toBeChecked()
  await user.click(block)
  expect(block).not.toBeChecked()
  expect(limit).toBeChecked()
  expect(keywords).toHaveValue('payment failed\nbalance too low\ninsufficient')
})

it('keeps probe help out of the layout and dismisses the focused hint with Escape', async () => {
  const user = userEvent.setup()
  render(<Settings />)
  const help = screen.getByRole('button', {
    name: /Fast recovery probe attempts/,
  })
  expect(
    screen.queryByText(/^Sub2API and New API balances/)
  ).not.toBeInTheDocument()
  await user.click(help)
  expect(await screen.findByText(/^Sub2API and New API balances/)).toBeVisible()
  await user.keyboard('{Escape}')
  expect(help).toHaveAttribute('aria-expanded', 'false')
  const attempts = screen.getByRole('spinbutton', {
    name: 'Fast recovery probe attempts',
  })
  await user.type(attempts, '0')
  expect(attempts).toHaveValue(150)
  expect(
    screen.getByRole('spinbutton', { name: 'Balance 403 failure threshold' })
  ).toHaveValue(3)
})

it('shows translated priority choices and leaves threshold values intact when switching strategy', async () => {
  const user = userEvent.setup()
  render(<Settings />)
  const routing = within(
    screen.getByRole('region', { name: 'Routing and health' })
  )
  const strategy = routing.getByRole('combobox', { name: 'Priority strategy' })
  expect(strategy).toHaveDisplayValue('Stability priority')
  await user.selectOptions(strategy, 'manual')
  expect(strategy).toHaveDisplayValue('Manual priority')
  expect(
    routing.getByRole('spinbutton', { name: 'Priority min samples' })
  ).toHaveValue(50)
})
