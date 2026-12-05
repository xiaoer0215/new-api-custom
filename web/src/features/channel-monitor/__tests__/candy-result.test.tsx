import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { useAuthStore } from '@/stores/auth-store'

import { QualityResult } from '../quality-result'

it.each([
  [undefined, 'No data'],
  [{ status: 'pass', answer: '21' }, '21 · Passed'],
  [{ status: 'fail', answer: '20' }, '20 · Failed'],
  [{ status: 'missing' }, 'Candy answer missing or invalid'],
])(
  'shows the latest candy result directly in the channel row',
  (candy, expected) => {
    const original = useAuthStore.getState()
    const client = new QueryClient()
    client.setQueryData(['quality-detail', 1], { candy })
    useAuthStore.setState({
      auth: { ...original.auth, user: { id: 1, role: 100, username: 'admin' } },
    })
    try {
      render(
        <QueryClientProvider client={client}>
          <QualityResult
            id={2}
            row={{
              tasks: [],
              counts: [
                {
                  channel_id: 2,
                  model: 'sample',
                  status: 'pass',
                  count: 1,
                  latest: 1,
                },
              ],
            }}
          />
        </QueryClientProvider>
      )
      expect(screen.getByText('Candy puzzle · ' + expected)).toBeVisible()
    } finally {
      useAuthStore.setState(original)
      client.clear()
    }
  }
)
