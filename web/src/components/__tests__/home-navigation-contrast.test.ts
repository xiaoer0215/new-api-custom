import { expect, it, vi } from 'vitest'

import { watchHomeNavigationContrast } from '../home-navigation-contrast'

it.each(['solid', 'gradient', 'pseudo-element'])(
  'follows the %s background under the wordmark even when the rest of the bar has the opposite color',
  async (surface) => {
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
    root.elementsFromPoint = (x) => [x > 60 && x < 100 ? left : rest]
    let darkOnLeft = true
    vi.stubGlobal('getComputedStyle', (el: Element, pseudo?: string) => {
      const dark = (el === left) === darkOnLeft
      const fill = dark ? 'rgb(30,20,65)' : 'rgb(255,255,255)'
      const painted = surface === 'pseudo-element' ? Boolean(pseudo) : !pseudo
      return {
        backgroundColor:
          painted && surface !== 'gradient' ? fill : 'rgba(0,0,0,0)',
        backgroundImage:
          painted && surface === 'gradient'
            ? `linear-gradient(${fill}, ${dark ? 'rgb(83,67,122)' : 'rgb(230,230,230)'})`
            : 'none',
        color: 'rgb(0,0,0)',
        content: surface === 'pseudo-element' && pseudo ? '""' : 'none',
      }
    })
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
      await vi.waitFor(() =>
        expect(selectLogo).toHaveBeenLastCalledWith('light')
      )
    } finally {
      cleanup?.()
      vi.unstubAllGlobals()
      page.remove()
    }
  }
)
