import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  COOKIE_CHOICE_KEY,
  clearAnalyticsCookies,
  enableConsentedAnalytics,
  readCookieChoice,
  saveCookieChoice,
} from '../consent'
import { CookieConsent } from '../index'
import { CookieSettingsCard } from '../settings-card'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: {
    children: React.ReactNode
    to: string
    className?: string
  }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
}))

beforeEach(() => {
  localStorage.removeItem(COOKIE_CHOICE_KEY)
  document.head.insertAdjacentHTML(
    'beforeend',
    '<script type="text/plain" data-cookie-consent="analytics" data-src="https://analytics.example.test/script.js" data-website-id="fixture"></script>'
  )
})
afterEach(() => {
  document
    .querySelectorAll('[data-cookie-consent="analytics"]')
    .forEach((node) => node.remove())
  localStorage.removeItem(COOKIE_CHOICE_KEY)
  vi.restoreAllMocks()
})

describe('cookie choices', () => {
  it('lets the account settings entry reopen and change an existing cookie choice', () => {
    saveCookieChoice('necessary')
    render(
      <>
        <CookieSettingsCard />
        <CookieConsent />
      </>
    )
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Cookie settings' })[0]
    )
    expect(
      screen.getByRole('region', { name: 'Cookie settings' })
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Allow analytics' }))
    expect(readCookieChoice()).toBe('analytics')
    expect(document.querySelectorAll('script[src]')).toHaveLength(1)
  })
  it('loads no analytics before consent or after choosing necessary-only, including reload', () => {
    const view = render(<CookieConsent />)
    expect(document.querySelector('script[src]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Only necessary' }))
    expect(readCookieChoice()).toBe('necessary')
    expect(document.querySelector('script[src]')).toBeNull()
    view.unmount()
    render(<CookieConsent />)
    expect(
      screen.queryByRole('region', { name: 'Cookie settings' })
    ).not.toBeInTheDocument()
    expect(document.querySelector('script[src]')).toBeNull()
  })

  it('reopens preferences and loads analytics only once after opting in', () => {
    saveCookieChoice('necessary')
    render(<CookieConsent />)
    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Allow analytics' }))
    expect(readCookieChoice()).toBe('analytics')
    enableConsentedAnalytics()
    expect(document.querySelectorAll('script[src]')).toHaveLength(1)
    expect(document.querySelector('script[src]')).toHaveAttribute(
      'data-website-id',
      'fixture'
    )
  })

  it('prompts again for malformed or expired choices', () => {
    localStorage.setItem(COOKIE_CHOICE_KEY, 'broken')
    expect(readCookieChoice()).toBeNull()
    localStorage.setItem(
      COOKIE_CHOICE_KEY,
      JSON.stringify({ choice: 'analytics', savedAt: 0 })
    )
    expect(readCookieChoice()).toBeNull()
  })

  it('still honors a necessary-only choice when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    render(<CookieConsent />)
    fireEvent.click(screen.getByRole('button', { name: 'Only necessary' }))
    expect(
      screen.queryByRole('region', { name: 'Cookie settings' })
    ).not.toBeInTheDocument()
    expect(document.querySelector('script[src]')).toBeNull()
  })

  it('clears analytics cookies while retaining the login hint', () => {
    document.cookie = '_ga=fixture; path=/'
    document.cookie = 'new_api_has_session=1; path=/'
    clearAnalyticsCookies()
    expect(document.cookie).not.toContain('_ga=')
    expect(document.cookie).toContain('new_api_has_session=1')
    document.cookie = 'new_api_has_session=; Max-Age=0; path=/'
  })
})
