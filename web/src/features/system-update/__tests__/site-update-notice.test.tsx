import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { SiteUpdateNotice } from '../site-update-notice'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

it('reminds each stale page independently and skips a fresh entry', () => {
  vi.stubEnv('VITE_REACT_APP_VERSION', 'v1.0.13')
  const first = render(<SiteUpdateNotice serverVersion='v1.0.14' />)
  fireEvent.click(
    within(first.container).getByRole('button', { name: 'Remind me later' })
  )
  const other = render(<SiteUpdateNotice serverVersion='v1.0.14' />)
  expect(within(other.container).getByText('Site updated')).toBeVisible()
  vi.stubEnv('VITE_REACT_APP_VERSION', 'v1.0.14')
  const fresh = render(<SiteUpdateNotice serverVersion='v1.0.14' />)
  expect(within(fresh.container).queryByText('Site updated')).toBeNull()
})

it('uses the first valid server release as the baseline for an untagged build', () => {
  vi.stubEnv('VITE_REACT_APP_VERSION', '')
  const view = render(<SiteUpdateNotice serverVersion='v0.0.0' />)
  view.rerender(<SiteUpdateNotice serverVersion='v2.1.0' />)
  expect(screen.queryByRole('button')).toBeNull()
  view.rerender(<SiteUpdateNotice serverVersion='v2.1.1' />)
  expect(screen.getByRole('button', { name: 'Refresh now' })).toBeVisible()
})

it('prompts an older page only after deployment and snoozes that release for 30 minutes', () => {
  vi.stubEnv('VITE_REACT_APP_VERSION', 'v1.0.12')
  vi.useFakeTimers()
  const view = render(<SiteUpdateNotice serverVersion='v1.0.12' />)
  expect(screen.queryByRole('button')).toBeNull()
  view.rerender(<SiteUpdateNotice serverVersion='v1.0.13' />)
  fireEvent.click(screen.getByRole('button', { name: 'Remind me later' }))
  act(() => vi.advanceTimersByTime(30 * 60_000 - 1))
  expect(screen.queryByRole('button')).toBeNull()
  act(() => vi.advanceTimersByTime(1))
  expect(screen.getByRole('button', { name: 'Refresh now' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Remind me later' }))
  view.rerender(<SiteUpdateNotice serverVersion='v1.0.14' />)
  expect(screen.getByRole('button', { name: 'Refresh now' })).toBeVisible()
  view.rerender(<SiteUpdateNotice serverVersion='v1.0.12' />)
  expect(screen.queryByRole('button')).toBeNull()
})
