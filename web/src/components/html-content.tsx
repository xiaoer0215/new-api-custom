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
import DOMPurify, { type Config } from 'dompurify'
import { useEffect, useMemo, useRef } from 'react'

import { cn } from '@/lib/utils'

import {
  watchHomeNavigationContrast,
  type HomeBackdrop,
} from './home-navigation-contrast'

/**
 * - `inline`: strict DOMPurify defaults, rendered with prose typography.
 * - `isolated`: rich admin HTML (styles, media, new-tab links) rendered in a
 *   Shadow DOM so it cannot restyle the page.
 * - `embedded`: the same rich sanitizing as `isolated`, rendered in the page
 *   DOM so page CSS, theme variables and in-page anchors still reach it. Use it
 *   for site chrome such as the footer.
 */
export type HtmlContentVariant = 'inline' | 'isolated' | 'embedded'

interface HtmlContentProps {
  onLogoBackdropChange?: (backdrop?: HomeBackdrop) => void
  content: string
  className?: string
  variant?: HtmlContentVariant
  inheritTheme?: boolean
  docsUrl?: string
  rewriteHref?: (href: string) => string
}

const isolatedContentSandbox =
  'allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation'

const isolatedContentBaseStyles = `
<style>
  :host {
    display: block;
    width: 100%;
    color: inherit;
    font: inherit;
  }

  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  img,
  video,
  iframe {
    max-width: 100%;
  }

  iframe {
    border: 0;
  }

  :host(.custom-home-content) :is(
    .uocode-landing .footer-bottom > a[href^="https://lmspeed.net/"],
    a[href="https://lmspeed.net/provider/yusr-ai"]:has(img)
  ) {
    position: fixed;
    left: auto;
    right: 100%;
    bottom: 16px;
    margin: 0;
  }

  @media screen and (min-resolution: 0.249dppx) and (max-resolution: 0.251dppx) {
    :host(.custom-home-content) :is(
      .uocode-landing .footer-bottom > a[href^="https://lmspeed.net/"],
      a[href="https://lmspeed.net/provider/yusr-ai"]:has(img)
    ) {
      left: 16px;
      right: auto;
    }
  }

  :host(.custom-home-content[data-quarter-zoom]) a[href="https://lmspeed.net/provider/yusr-ai"]:has(img) {
    left: 16px;
    right: auto;
  }
</style>
`

const richSanitizeOptions = {
  ADD_ATTR: [
    'allowfullscreen',
    'autoplay',
    'class',
    'controls',
    'default',
    'id',
    'kind',
    'label',
    'loading',
    'loop',
    'muted',
    'playsinline',
    'poster',
    'preload',
    'referrerpolicy',
    'rel',
    'srclang',
    'style',
    'target',
  ],
  ADD_TAGS: ['audio', 'iframe', 'picture', 'source', 'style', 'track', 'video'],
  FORBID_ATTR: ['srcdoc'],
  FORBID_TAGS: ['base', 'embed', 'link', 'meta', 'object', 'script'],
  FORCE_BODY: true,
} satisfies Config

function hardenRichHtml(
  html: string,
  rewriteHref?: (href: string) => string
): string {
  if (typeof document === 'undefined') {
    return html
  }

  const template = document.createElement('template')
  template.innerHTML = html
  if (rewriteHref) {
    template.content.querySelectorAll('a[href]').forEach((link) => {
      const href = link.getAttribute('href')
      if (href) link.setAttribute('href', rewriteHref(href))
    })
  }

  template.content.querySelectorAll('a[target="_blank"]').forEach((link) => {
    const rel = new Set(
      link.getAttribute('rel')?.split(/\s+/).filter(Boolean) ?? []
    )

    rel.add('noopener')
    rel.add('noreferrer')
    link.setAttribute('rel', [...rel].join(' '))
  })

  template.content.querySelectorAll('iframe').forEach((frame) => {
    frame.removeAttribute('srcdoc')
    frame.setAttribute('sandbox', isolatedContentSandbox)
    frame.setAttribute('referrerpolicy', 'no-referrer')

    if (!frame.hasAttribute('loading')) {
      frame.setAttribute('loading', 'lazy')
    }
  })

  return template.innerHTML
}

function sanitizeHtmlContent(
  content: string,
  variant: HtmlContentVariant,
  rewriteHref?: (href: string) => string
): string {
  if (variant === 'inline') {
    return DOMPurify.sanitize(content)
  }

  return hardenRichHtml(DOMPurify.sanitize(content, richSanitizeOptions), rewriteHref)
}

function syncDarkClass(wrapper: HTMLElement): void {
  const isDark = document.documentElement.classList.contains('dark')
  wrapper.classList.toggle('dark', isDark)
  // The shadow wrapper's .dark rules must not replace the selected site palette.
  const theme = getComputedStyle(document.body)
  for (const name of [
    '--background',
    '--foreground',
    '--card',
    '--primary',
    '--primary-foreground',
    '--muted-foreground',
    '--border',
    '--accent',
    '--ui-radius',
  ]) {
    wrapper.style.setProperty(name, theme.getPropertyValue(name))
  }
}

function IsolatedHtmlContent(props: {
  onLogoBackdropChange?: (backdrop?: HomeBackdrop) => void
  className?: string
  html: string
  inheritTheme: boolean
  docsUrl?: string
}): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }

    const shadowRoot =
      container.shadowRoot ?? container.attachShadow({ mode: 'open' })
    const applicationStyleNodes = [
      ...document.head.querySelectorAll<HTMLLinkElement | HTMLStyleElement>(
        'style, link[rel="stylesheet"]'
      ),
    ].map((node) => node.cloneNode(true))

    const wrapper = document.createElement('div')
    if (props.inheritTheme) {
      syncDarkClass(wrapper)
    } else {
      wrapper.style.cssText =
        'color: #252c36; background: #fff; color-scheme: light; font-family: system-ui, sans-serif;'
    }
    wrapper.innerHTML = props.html
    const docsUrl = props.docsUrl
    if (docsUrl !== undefined) {
      wrapper.querySelectorAll('span[data-site-origin]').forEach((element) => {
        element.textContent = window.location.origin
      })
      wrapper
        .querySelectorAll<HTMLAnchorElement>('a[data-site-docs]')
        .forEach((link) => {
          let url = new URL(link.href)
          try {
            const docs = new URL(docsUrl, window.location.origin)
            if (
              ['http:', 'https:'].includes(docs.protocol) &&
              props.docsUrl !== '/docs'
            )
              url = docs
          } catch {
            // Keep the sanitized, localized documentation link.
          }
          link.href = url.href
          if (link.hasAttribute('data-show-url')) link.textContent = url.href
        })
    }

    const contentTemplate = document.createElement('template')
    contentTemplate.innerHTML = isolatedContentBaseStyles

    shadowRoot.replaceChildren(
      ...(props.inheritTheme ? applicationStyleNodes : []),
      contentTemplate.content,
      wrapper
    )

    if (!props.inheritTheme) {
      const stopContrast = watchHomeNavigationContrast(
        container,
        shadowRoot,
        props.onLogoBackdropChange
      )
      // Desktop page zoom changes the CSS viewport relative to the browser
      // window even on high-DPI screens where resolution alone is ambiguous.
      const syncZoom = () => {
        const ratio = window.outerWidth / window.innerWidth
        container.toggleAttribute(
          'data-quarter-zoom',
          Math.abs(ratio - 0.25) < 0.01
        )
      }
      syncZoom()
      window.addEventListener('resize', syncZoom)
      return () => {
        stopContrast?.()
        window.removeEventListener('resize', syncZoom)
        container.removeAttribute('data-quarter-zoom')
      }
    }
    const observer = new MutationObserver(() => syncDarkClass(wrapper))
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-theme-preset', 'data-theme-radius'],
    })

    return () => observer.disconnect()
  }, [
    props.html,
    props.inheritTheme,
    props.docsUrl,
    props.onLogoBackdropChange,
  ])

  return (
    <div ref={containerRef} className={cn('block w-full', props.className)} />
  )
}

export function HtmlContent(props: HtmlContentProps) {
  const variant = props.variant ?? 'inline'
  const html = useMemo(
    () => sanitizeHtmlContent(props.content, variant, props.rewriteHref),
    [props.content, props.rewriteHref, variant]
  )

  if (variant === 'isolated') {
    return (
      <IsolatedHtmlContent
        onLogoBackdropChange={props.onLogoBackdropChange}
        className={props.className}
        html={html}
        inheritTheme={props.inheritTheme !== false}
        docsUrl={props.docsUrl}
      />
    )
  }

  if (variant === 'embedded') {
    return (
      <div
        className={props.className}
        // eslint-disable-next-line react/no-danger -- html is sanitized above
        dangerouslySetInnerHTML={{ __html: html }}
      />
    )
  }

  return (
    <div
      className={cn(
        'prose prose-neutral dark:prose-invert max-w-none',
        props.className
      )}
      // eslint-disable-next-line react/no-danger -- html is sanitized above
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
