/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createJSONStorage } from 'zustand/middleware'

import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { CachedPriceCell } from '../components/cached-price-cell'
import { ModelCard } from '../components/model-card'
import { ModelCardGrid } from '../components/model-card-grid'
import type { PricingModel } from '../types'

function pricingModel(overrides: Partial<PricingModel> = {}): PricingModel {
  return {
    id: 1,
    model_name: 'example-model',
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 3,
    enable_groups: ['default', 'premium'],
    group_ratio: { default: 1, premium: 3 },
    ...overrides,
  }
}

function renderModelGrid(models: PricingModel[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  queryClient.setQueryData(['perf-metrics-summary', 24], {
    success: true,
    data: { models: [] },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ModelCardGrid models={models} onModelClick={vi.fn()} />
    </QueryClientProvider>
  )
}

const originalStorage = useSystemConfigStore.persist.getOptions().storage

beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
    clear: () => storage.clear(),
    key: (index: number) => [...storage.keys()][index] ?? null,
    get length() {
      return storage.size
    },
  })
  useSystemConfigStore.persist.setOptions({
    storage: createJSONStorage(() => localStorage),
  })
  useSystemConfigStore.getState().setConfig({
    currency: { ...DEFAULT_CURRENCY_CONFIG, quotaDisplayType: 'USD' },
  })
})

afterEach(() => {
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
  vi.useRealTimers()
  vi.unstubAllGlobals()
  useSystemConfigStore.persist.setOptions({ storage: originalStorage })
})

describe('model cards', () => {
  it('shows separate generic and image cache prices including a free image cache', () => {
    render(
      <CachedPriceCell
        model={pricingModel({
          billing_mode: 'tiered_expr',
          billing_expr:
            'tier("standard", p * 5 + cr * 1.25 + img * 8 + img_cr * 0 + c * 30)',
        })}
        options={{ tokenUnit: 'M' }}
      />
    )

    expect(screen.getByText('Cache Read').parentElement).toHaveTextContent(
      '$1.25'
    )
    expect(screen.getByText('Image Cache').parentElement).toHaveTextContent(
      '$0'
    )
  })

  it('shows fixed prices per request in both token display units', () => {
    const model = pricingModel({
      billing_mode: 'tiered_expr',
      billing_expr: 'tier("request", fixed(0.01))',
    })
    const { rerender } = render(
      <ModelCard model={model} onClick={vi.fn()} tokenUnit='K' />
    )

    expect(screen.getByText('Per-call').parentElement).toHaveTextContent(
      'Per-call $0.01'
    )
    rerender(<ModelCard model={model} onClick={vi.fn()} tokenUnit='M' />)
    expect(screen.getByText('$0.01')).toBeVisible()
    expect(screen.queryByText('/ 1M')).not.toBeInTheDocument()
  })

  it('updates the current time tier at a minute boundary and after returning to the page', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-07T08:59:59+08:00'))
    const model = pricingModel({
      billing_mode: 'tiered_expr',
      billing_expr:
        'hour("Asia/Shanghai") >= 9 && hour("Asia/Shanghai") < 12 ? tier("peak", p * 3 + c * 9) : tier("off_peak", p * 1.5 + c * 4.5)',
    })
    render(<ModelCard model={model} onClick={vi.fn()} tokenUnit='M' />)

    expect(screen.getByText('$1.5')).toBeVisible()
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByText('$3')).toBeVisible()
    act(() => {
      vi.setSystemTime(new Date('2026-09-07T12:00:00+08:00'))
      fireEvent(document, new Event('visibilitychange'))
    })
    expect(screen.getByText('$1.5')).toBeVisible()
  })

  it('copies the complete model ID without opening details', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    const name = 'provider/model-with-a-long-name-and-a-version-suffix-20260906'
    render(
      <ModelCard model={pricingModel({ model_name: name })} onClick={onClick} />
    )

    expect(screen.getByRole('heading', { name })).toHaveAttribute('title', name)
    await user.click(screen.getByRole('button', { name: 'Copy model name' }))
    expect(await navigator.clipboard.readText()).toBe(name)
    expect(onClick).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Details' }))
    expect(onClick).toHaveBeenCalledOnce()
    expect(onClick).toHaveBeenCalledWith(name)
  })

  it('renders the compact model ID card with latency, throughput and three status bars', () => {
    render(
      <ModelCard
        model={pricingModel({
          description: 'Compact legacy card',
          supported_endpoint_types: ['openai', 'responses'],
          tags: 'chat,reasoning',
        })}
        onClick={vi.fn()}
        perf={{
          avg_latency_ms: 11_000,
          avg_tps: 45,
          success_rate: 100,
          recent_success_series: [
            { ts: 1, success_rate: 100 },
            { ts: 2, success_rate: 92 },
            { ts: 3, success_rate: 70 },
          ],
        }}
      />
    )

    expect(screen.getByRole('heading', { name: 'example-model' })).toBeVisible()
    expect(screen.getByText('Compact legacy card')).toBeVisible()
    expect(screen.getByText('default')).toBeVisible()
    expect(screen.getByText('openai')).toBeVisible()
    expect(screen.getByText('responses')).toBeVisible()
    expect(screen.getByText('chat')).toBeVisible()
    expect(screen.getByText('reasoning')).toBeVisible()
    const performance = screen.getByLabelText(
      'Performance metrics for the last 24 hours'
    )
    expect(within(performance).getByText('11s')).toBeVisible()
    expect(within(performance).getByText('45t')).toBeVisible()
    expect(within(performance).getByTitle('Success rate: 100.0%')).toBeVisible()
    expect(
      within(performance).getByRole('img', {
        name: 'Recent success-rate samples; gray bars indicate missing data.',
      })
    ).toHaveTextContent('')
    expect(
      within(performance).getByRole('img', {
        name: 'Recent success-rate samples; gray bars indicate missing data.',
      }).children
    ).toHaveLength(3)
  })

  it('keeps the old compact metadata overflow count', () => {
    render(
      <ModelCard
        model={pricingModel({
          enable_groups: ['default', 'premium', 'internal'],
          supported_endpoint_types: ['openai', 'responses', 'claude'],
          tags: 'chat,reasoning,vision',
        })}
        onClick={vi.fn()}
      />
    )

    expect(screen.getByText('default')).toBeVisible()
    expect(screen.getByText('openai')).toBeVisible()
    expect(screen.getByText('responses')).toBeVisible()
    expect(screen.getByText('chat')).toBeVisible()
    expect(screen.getByText('reasoning')).toBeVisible()
    expect(screen.getByText('+4')).toBeVisible()
    expect(screen.queryByText('premium')).not.toBeInTheDocument()
    expect(screen.queryByText('claude')).not.toBeInTheDocument()
    expect(screen.queryByText('vision')).not.toBeInTheDocument()
  })

  it('keeps group and recharge pricing correct when changing token units', () => {
    const props = {
      model: pricingModel({ cache_ratio: 0 }),
      onClick: vi.fn(),
      selectedGroup: 'premium',
      showRechargePrice: true,
      priceRate: 3,
      usdExchangeRate: 6,
    }
    const { rerender } = render(<ModelCard {...props} tokenUnit='M' />)
    let pricing = screen.getByRole('group', { name: 'Pricing' })

    expect(within(pricing).getByText('Input').parentElement).toHaveTextContent(
      '$3'
    )
    expect(within(pricing).getByText('Output').parentElement).toHaveTextContent(
      '$9'
    )
    expect(within(pricing).getByText('Cached').parentElement).toHaveTextContent(
      '$0'
    )
    expect(screen.getByText('1M')).toBeVisible()

    rerender(<ModelCard {...props} tokenUnit='K' />)
    pricing = screen.getByRole('group', { name: 'Pricing' })
    expect(within(pricing).getByText('Input').parentElement).toHaveTextContent(
      '$0.003'
    )
    expect(within(pricing).getByText('Output').parentElement).toHaveTextContent(
      '$0.009'
    )
    expect(screen.getByText('1K')).toBeVisible()
  })

  it('shows the unconfigured usage message without inventing a token price', () => {
    render(
      <ModelCard
        model={pricingModel({
          billing_usage_schema: { seconds: { type: 'number', unit: 'second' } },
        })}
        onClick={vi.fn()}
      />
    )

    expect(
      screen.getByText('Usage-based billing · price not configured')
    ).toBeVisible()
    expect(screen.queryByText('Input')).not.toBeInTheDocument()
  })

  it('keeps an unrecognized expression visible with the special billing message', () => {
    const expression =
      'u("seconds") > 30 ? tier("long", u("seconds") * 0.3) : tier("short", u("seconds") * 0.4)'
    render(
      <ModelCard
        model={pricingModel({
          billing_mode: 'tiered_expr',
          billing_expr: expression,
          billing_usage_schema: { seconds: { type: 'number', unit: 'second' } },
        })}
        onClick={vi.fn()}
      />
    )

    expect(screen.getByText('Special billing expression')).toBeVisible()
    expect(screen.getByText(expression)).toBeVisible()
  })

  it('paginates model cards and disables navigation at both boundaries', async () => {
    const models = Array.from({ length: 21 }, (_, index) =>
      pricingModel({ id: index + 1, model_name: `model-${index + 1}` })
    )
    const user = userEvent.setup()
    renderModelGrid(models)

    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(20)
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'model-21' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
  })

  it('uses the legacy three-column desktop grid', () => {
    renderModelGrid([pricingModel()])

    const grid = screen
      .getByRole('heading', { name: 'example-model' })
      .closest('.grid')
    expect(grid).toHaveClass('md:grid-cols-2', 'lg:grid-cols-3')
  })
})
