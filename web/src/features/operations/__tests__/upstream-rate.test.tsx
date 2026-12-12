import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { expect, it } from 'vitest'

import { api } from '@/lib/api'

import { UpstreamRate } from '../upstream-rate'

it('loads a live rate after StrictMode cancels the first mount', async () => {
  const previous = api.defaults.adapter
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  api.defaults.adapter = async (config) => ({
    config,
    status: 200,
    statusText: 'OK',
    headers: {},
    data: { success: true, data: { rate: 0.065 } },
  })
  try {
    render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <UpstreamRate
            account={{
              id: 27,
              kind: 'sub2api',
              name: 'fixture',
              remark: '',
              rate: null,
              status: 'ok',
              amount: null,
              unlimited: false,
              unit: 'USD',
              read_at: 0,
              windows: 0,
            }}
          />
        </QueryClientProvider>
      </StrictMode>
    )
    expect(await screen.findByText('×0.065')).toBeVisible()
  } finally {
    api.defaults.adapter = previous
    client.clear()
  }
})
