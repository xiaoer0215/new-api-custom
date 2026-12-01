import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { RichContent } from '@/components/rich-content'
import { localizeHref } from '@/i18n/localized-urls'

describe('custom homepage navigation', () => {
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
