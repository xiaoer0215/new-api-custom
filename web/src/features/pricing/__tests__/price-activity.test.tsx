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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { Pricing } from '../index'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
}))

vi.mock('@/lib/api', () => ({
  api: { get: mocks.apiGet },
}))

vi.mock('@/components/layout/components/public-layout', () => ({
  PublicLayout: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))

vi.mock('@/components/page-transition', () => ({
  PageTransition: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))

vi.mock('../components', () => ({
  LoadingSkeleton: () => <div>loading</div>,
  EmptyState: () => <div>empty</div>,
  SearchBar: () => <div>search</div>,
  PricingTable: () => <div>table</div>,
  PricingSidebar: () => <div>sidebar</div>,
  PricingToolbar: () => <div>toolbar</div>,
  ModelCardGrid: () => <div>cards</div>,
  ModelDetailsDrawer: () => null,
}))

vi.mock('../hooks/use-pricing-data', () => ({
  usePricingData: () => ({
    models: [],
    vendors: [],
    groupRatio: {},
    groupDisplayNames: {},
    usableGroup: {},
    endpointMap: {},
    autoGroups: [],
    isLoading: false,
    priceRate: 1,
    usdExchangeRate: 1,
  }),
}))

vi.mock('../hooks/use-filters', () => ({
  useFilters: () => ({
    searchInput: '',
    sortBy: 'name',
    vendorFilter: 'all',
    groupFilter: 'all',
    quotaTypeFilter: 'all',
    endpointTypeFilter: 'all',
    tagFilter: 'all',
    tokenUnit: 'M',
    viewMode: 'table',
    showRechargePrice: false,
    setSearchInput: vi.fn(),
    setSortBy: vi.fn(),
    setVendorFilter: vi.fn(),
    setGroupFilter: vi.fn(),
    setQuotaTypeFilter: vi.fn(),
    setEndpointTypeFilter: vi.fn(),
    setTagFilter: vi.fn(),
    setTokenUnit: vi.fn(),
    setViewMode: vi.fn(),
    setShowRechargePrice: vi.fn(),
    filteredModels: [],
    hasActiveFilters: false,
    activeFilterCount: 0,
    availableTags: [],
    clearFilters: vi.fn(),
    clearSearch: vi.fn(),
  }),
}))

describe('price activity', () => {
  beforeEach(() => {
    const latest = new Date()
    latest.setHours(12, 0, 0, 0)
    const earlierToday = new Date(latest)
    earlierToday.setHours(11)
    const previousDay = new Date(latest)
    previousDay.setDate(previousDay.getDate() - 1)
    const previousDayEarlier = new Date(previousDay)
    previousDayEarlier.setHours(10)
    mocks.apiGet.mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            at: latest.toISOString(),
            kind: 'model',
            name: 'latest-model',
            field: 'Input',
            previous: 0.5,
            current: 1,
          },
          {
            at: earlierToday.toISOString(),
            kind: 'model',
            name: 'earlier-today-model',
            field: 'Output',
            previous: 1,
            current: 2,
          },
          {
            at: previousDay.toISOString(),
            kind: 'group',
            name: 'vip',
            field: 'ratio',
            previous: null,
            current: 2,
          },
          {
            at: previousDayEarlier.toISOString(),
            kind: 'group',
            name: 'basic',
            field: 'ratio',
            previous: 1,
            current: 0.8,
          },
        ],
      },
    })
  })

  it('opens the drawer with only the latest group expanded', async () => {
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Pricing />
      </QueryClientProvider>
    )

    expect(await screen.findAllByText(/latest-model/)).toHaveLength(2)
    expect(
      screen.getAllByText(/earlier-today-model/).length
    ).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('vip')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Price activity' }))

    const dialog = await screen.findByRole('dialog', {
      name: 'Price activity',
    })
    const groups = dialog.querySelectorAll('details')
    // Events within one hour belong to the same activity group.
    expect(groups).toHaveLength(3)
    expect(groups[0]).toHaveAttribute('open')
    expect(groups[1]).not.toHaveAttribute('open')
    expect(groups[2]).not.toHaveAttribute('open')
    expect(groups[0]).toHaveTextContent('earlier-today-model')
    expect(groups[0]?.querySelector('summary')).toHaveTextContent(
      /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/
    )
    expect(dialog).not.toHaveTextContent('Changed')
    expect(
      screen.getAllByText(/earlier-today-model/).length
    ).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('vip')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Close')).toHaveLength(1)
    expect(
      dialog.parentElement?.querySelector('[aria-hidden="true"]')
    ).not.toBe(null)

    const secondSummary = groups[1]?.querySelector('summary')
    expect(secondSummary).not.toBeNull()
    await user.click(secondSummary as HTMLElement)
    await waitFor(() => expect(groups[1]).toHaveAttribute('open'))
  })

  it('keeps different past-day times separate and shows seconds', async () => {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    yesterday.setHours(12, 0, 0, 0)
    const yesterdayEarlier = new Date(yesterday)
    yesterdayEarlier.setHours(10)
    mocks.apiGet.mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            at: yesterday.toISOString(),
            kind: 'model',
            name: 'yesterday-latest',
            field: 'Input',
            previous: 0.5,
            current: 1,
          },
          {
            at: yesterdayEarlier.toISOString(),
            kind: 'model',
            name: 'yesterday-earlier',
            field: 'Output',
            previous: 1,
            current: 2,
          },
        ],
      },
    })
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Pricing />
      </QueryClientProvider>
    )

    await user.click(
      await screen.findByRole('button', { name: 'Price activity' })
    )

    const dialog = await screen.findByRole('dialog', {
      name: 'Price activity',
    })
    const groups = dialog.querySelectorAll('details')
    expect(groups).toHaveLength(2)
    expect(groups[0]).toHaveAttribute('open')
    expect(groups[1]).not.toHaveAttribute('open')
    expect(groups[0]).toHaveTextContent('yesterday-latest')
    expect(groups[0]?.querySelector('summary')).toHaveTextContent(
      /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/
    )
    expect(groups[1]?.querySelector('summary')).toHaveTextContent(
      /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/
    )
    await user.click(groups[1]?.querySelector('summary') as HTMLElement)
    await waitFor(() => expect(groups[1]).toHaveAttribute('open'))
    expect(groups[1]).toHaveTextContent('yesterday-earlier')
  })
})
