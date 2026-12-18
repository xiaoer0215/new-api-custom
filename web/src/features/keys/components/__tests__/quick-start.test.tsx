/*
Copyright (C) 2023-2026 QuantumNous
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { localizedNavigationHref } from '@/i18n/language-routing'

import { ApiEndpointsPanel } from '../api-endpoints-panel'

it.each([
  [
    ' https://guide.example.org/start?q=1#sdk ',
    'https://guide.example.org/start?q=1#sdk',
  ],
  ['https://docs.newapi.pro', 'https://docs.newapi.pro'],
  ['  ', localizedNavigationHref('/docs')],
  ['javascript:void(0)', localizedNavigationHref('/docs')],
  ['/guide', localizedNavigationHref('/guide')],
])(
  'uses the site documentation setting %s for quick start',
  (docs_link, expected) => {
    const client = new QueryClient({
      defaultOptions: { queries: { enabled: false } },
    })
    client.setQueryData(['status'], { docs_link })
    render(
      <QueryClientProvider client={client}>
        <ApiEndpointsPanel />
      </QueryClientProvider>
    )
    expect(screen.getByRole('link', { name: 'Quick start' })).toHaveAttribute(
      'href',
      expected
    )
  }
)
