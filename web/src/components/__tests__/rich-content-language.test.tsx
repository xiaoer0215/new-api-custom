import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { HtmlContent } from '@/components/html-content'
import { RichContent } from '@/components/rich-content'
import { localizeHref } from '@/i18n/localized-urls'

describe('custom homepage navigation', () => {
  it('updates the quarter-zoom badge placement when desktop page zoom changes on a high-DPI display', () => {
    vi.stubGlobal('outerWidth', 1440)
    vi.stubGlobal('innerWidth', 1440)
    vi.stubGlobal('devicePixelRatio', 2)
    try {
      const page = render(
        <HtmlContent
          className='custom-home-content'
          variant='isolated'
          inheritTheme={false}
          content='<footer><a href="https://lmspeed.net/provider/yusr-ai"><img alt="LMSpeed"></a></footer>'
        />
      )
      const host = page.container.firstElementChild
      expect(host).not.toHaveAttribute('data-quarter-zoom')
      vi.stubGlobal('innerWidth', 5760)
      fireEvent.resize(window)
      expect(host).toHaveAttribute('data-quarter-zoom')
      vi.stubGlobal('innerWidth', 2880)
      fireEvent.resize(window)
      expect(host).not.toHaveAttribute('data-quarter-zoom')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps configured links in the homepage without appending a second footer', () => {
    const href = 'https://lmspeed.net/provider/example'
    const page = render(
      <HtmlContent
        content={`<a href="${href}">LMSpeed</a>`}
        variant='isolated'
      />
    )
    expect(
      page.container.firstElementChild?.shadowRoot
        ?.querySelector('a')
        ?.getAttribute('href')
    ).toBe(href)
    expect(page.container.querySelector('footer')).toBeNull()
  })

  it.each(['html', 'markdown'] as const)(
    'updates %s page links when the selected language changes',
    (mode) => {
      const content =
        mode === 'html'
          ? '<a href="/console?tab=keys#usage">Console</a>'
          : '[Console](/console?tab=keys#usage)'
      const view = (language: string) => (
        <RichContent
          mode={mode}
          htmlVariant='isolated'
          content={content}
          rewriteHref={(href) => localizeHref(href, language, 'en')}
        />
      )
      const page = render(view('zhCN'))
      const link = () =>
        (
          page.container.firstElementChild?.shadowRoot ?? page.container
        ).querySelector('a')
      expect(link()?.getAttribute('href')).toBe('/zh/console?tab=keys#usage')
      page.rerender(view('en'))
      expect(link()?.getAttribute('href')).toBe('/console?tab=keys#usage')
    }
  )
})
