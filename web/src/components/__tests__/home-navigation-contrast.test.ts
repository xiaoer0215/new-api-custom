import { expect, it, vi } from 'vitest'

import { watchHomeNavigationContrast } from '../home-navigation-contrast'

it('follows the background under the logo when the rest of the bar has the opposite color', async () => {
  const page = document.createElement('div')
  page.className = 'public-custom-home'
  const bar = document.createElement('header')
  bar.className = 'legacy-public-bar'
  const logo = document.createElement('div')
  logo.dataset.homeNavLogo = ''
  bar.append(logo)
  const host = document.createElement('main')
  page.append(bar, host)
  document.body.append(page)
  const root = host.attachShadow({ mode: 'open' })
  const left = document.createElement('section')
  const rest = document.createElement('section')
  root.append(left, rest)
  bar.getBoundingClientRect = () =>
    DOMRect.fromRect({ width: 1000, height: 48 })
  logo.getBoundingClientRect = () =>
    DOMRect.fromRect({ width: 100, height: 40 })
  root.elementsFromPoint = (x) => [x < 100 ? left : rest]
  let darkOnLeft = true
  vi.stubGlobal('getComputedStyle', (el: Element) => ({
    backgroundColor:
      (el === left) === darkOnLeft ? 'rgb(0,0,0)' : 'rgb(255,255,255)',
    backgroundImage: 'none',
    content: 'none',
  }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  const selectLogo = vi.fn()
  let cleanup: (() => void) | undefined
  try {
    cleanup = watchHomeNavigationContrast(host, root, selectLogo)
    expect(selectLogo).toHaveBeenLastCalledWith('dark')
    expect(bar.dataset.backdrop).toBe('light')
    darkOnLeft = false
    window.dispatchEvent(new Event('scroll'))
    await vi.waitFor(() => expect(selectLogo).toHaveBeenLastCalledWith('light'))
  } finally {
    cleanup?.()
    vi.unstubAllGlobals()
    page.remove()
  }
})
