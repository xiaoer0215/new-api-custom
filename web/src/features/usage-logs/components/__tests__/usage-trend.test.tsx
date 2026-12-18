/*
Copyright (C) 2023-2026 QuantumNous
*/
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { UsageTrend } from '../usage-trend'

const initialConfig = useSystemConfigStore.getState().config

afterEach(() => {
  useSystemConfigStore.getState().setConfig(initialConfig)
})

it('updates both the scale and the currency suffix and omits it for non-cost metrics', () => {
  const setCurrency = useSystemConfigStore.getState().setConfig
  setCurrency({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
  render(
    <UsageTrend
      daily
      points={[{ at: 86400, quota: 500000, tokens: 12, count: 4 }]}
    />
  )
  expect(screen.getByText('1$')).toBeVisible()
  expect(screen.getByText('0$')).toBeVisible()

  act(() =>
    setCurrency({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        quotaDisplayType: 'CNY',
        usdExchangeRate: 8,
      },
    })
  )
  expect(screen.getByText('8¥')).toBeVisible()
  expect(screen.queryByText('1$')).toBeNull()

  act(() =>
    setCurrency({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        quotaDisplayType: 'CUSTOM',
        customCurrencySymbol: '星币',
        customCurrencyExchangeRate: 2,
      },
    })
  )
  expect(screen.getByText('2星币')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Requests' }))
  expect(screen.getByText('4')).toBeVisible()
  expect(screen.queryByText(/星币/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Tokens' }))
  expect(screen.getByText('12')).toBeVisible()
  expect(screen.queryByText(/星币/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Cost' }))
  act(() =>
    setCurrency({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        quotaDisplayType: 'TOKENS',
        displayInCurrency: false,
      },
    })
  )
  // The 500K peak fits in four 150K intervals.
  expect(screen.getByText('600K')).toBeVisible()
  expect(screen.queryByText(/星币/)).toBeNull()
})

it('keeps the scale visible without requests and supports keyboard inspection', () => {
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
  const view = render(<UsageTrend daily={false} points={[]} />)
  expect(screen.getByText('No data')).toBeVisible()
  expect(screen.getByText('0.25$')).toBeVisible()
  view.rerender(
    <UsageTrend
      daily={false}
      points={[
        { at: 86400, quota: 500000, count: 2, tokens: 12 },
        { at: 90000, quota: 1000000, count: 3, tokens: 24 },
      ]}
    />
  )
  const chart = screen.getByRole('img', { name: 'Cost trend' })
  expect(screen.queryByText(/·/)).toBeNull()
  fireEvent.keyDown(chart, { key: 'ArrowRight' })
  expect(screen.getByText(/·.*\$2/)).toBeVisible()
  fireEvent.keyDown(chart, { key: 'ArrowLeft' })
  expect(screen.getByText(/·.*\$1/)).toBeVisible()
  fireEvent.pointerLeave(chart)
  expect(screen.queryByText(/·/)).toBeNull()
})
