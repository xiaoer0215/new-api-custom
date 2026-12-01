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
import { act, render, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { useLocalizedDocumentTitle } from '@/lib/document-title'
import { mapStatusDataToConfig } from '@/lib/status-query'
import { useSystemConfigStore } from '@/stores/system-config-store'

const route = vi.hoisted(() => ({ pathname: '/' }))
vi.mock('@tanstack/react-router', () => ({
  useRouterState: () => route.pathname,
}))

function Probe() {
  useLocalizedDocumentTitle()
  return null
}

beforeEach(() => {
  route.pathname = '/'
  useSystemConfigStore.getState().setConfig(
    mapStatusDataToConfig({
      system_name: 'Example',
      system_subtitle: 'Build better',
      system_description: 'Site summary',
      seo_description: 'Search summary',
      seo_keywords: 'AI, API',
    })
  )
})

it('shows the subtitle only on home and clears obsolete SEO values', async () => {
  const page = render(<Probe />)
  expect(document.title).toBe('Example - Build better')
  expect(document.querySelector('meta[name="description"]')).toHaveAttribute(
    'content',
    'Search summary'
  )
  expect(document.querySelector('meta[name="keywords"]')).toHaveAttribute(
    'content',
    'AI, API'
  )
  route.pathname = '/pricing'
  page.rerender(<Probe />)
  expect(document.title).toBe('Model catalog - Example')
  route.pathname = '/region-blocked'
  page.rerender(<Probe />)
  expect(document.title).toBe('Unavailable - Example')
  route.pathname = '/system-settings/site/system-info'
  page.rerender(<Probe />)
  expect(document.title).toBe('Site Settings - Example')
  act(() =>
    useSystemConfigStore.getState().setConfig({ systemSubtitle: 'Updated' })
  )
  await waitFor(() => expect(document.title).toBe('Site Settings - Example'))
  for (const selector of [
    'meta[name="title"]',
    'meta[property="og:title"]',
    'meta[name="twitter:title"]',
  ]) {
    expect(document.querySelector(selector)).toHaveAttribute(
      'content',
      'Site Settings - Example'
    )
  }
  route.pathname = '/'
  page.rerender(<Probe />)
  expect(document.title).toBe('Example - Updated')
  act(() =>
    useSystemConfigStore.getState().setConfig(
      mapStatusDataToConfig({
        system_name: 'Example',
        system_description: 'Site summary',
        seo_description: '',
        seo_keywords: '',
      })
    )
  )
  await waitFor(() => expect(document.title).toBe('Home - Example'))
  expect(document.querySelector('meta[name="description"]')).toHaveAttribute(
    'content',
    'Site summary'
  )
  expect(document.querySelector('meta[name="keywords"]')).toHaveAttribute(
    'content',
    ''
  )
  expect(document.querySelectorAll('meta[name="description"]')).toHaveLength(1)
})
