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

export type HtmlContentVariant = 'inline' | 'isolated'

interface HtmlContentProps {
  content: string
  className?: string
  variant?: HtmlContentVariant
  inheritTheme?: boolean
  showExternalLinks?: boolean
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
</style>
`

const isolatedSanitizeOptions = {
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

function hardenIsolatedHtml(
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
  if (variant === 'isolated') {
    const html = DOMPurify.sanitize(content, isolatedSanitizeOptions)

    return hardenIsolatedHtml(html, rewriteHref)
  }

  return DOMPurify.sanitize(content)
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
  className?: string
  html: string
  inheritTheme: boolean
  showExternalLinks?: boolean
}): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLElement>(null)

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

    // Shadow DOM anchors are outside document.links. Publish ordinary links
    // for the custom homepage using the same sanitized document.
    if (footerRef.current) {
      const links = new Map<string, HTMLAnchorElement>()
      for (const source of wrapper.querySelectorAll<HTMLAnchorElement>(
        'a[href]'
      )) {
        const href = source.getAttribute('href')?.trim()
        if (!href || !/^https?:\/\//i.test(href)) continue
        if (
          !source.hostname ||
          source.username ||
          source.password ||
          links.has(source.href)
        )
          continue
        const link = document.createElement('a')
        link.href = source.href
        link.textContent = source.hostname
        link.rel = source.rel
        link.className = 'underline underline-offset-4'
        links.set(source.href, link)
      }
      footerRef.current.replaceChildren(...links.values())
    }

    const contentTemplate = document.createElement('template')
    contentTemplate.innerHTML = isolatedContentBaseStyles

    shadowRoot.replaceChildren(
      ...(props.inheritTheme ? applicationStyleNodes : []),
      contentTemplate.content,
      wrapper
    )

    if (!props.inheritTheme) return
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
  }, [props.html, props.inheritTheme, props.showExternalLinks])

  return (
    <>
      <div ref={containerRef} className={cn('block w-full', props.className)} />
      {props.showExternalLinks && (
        <footer
          ref={footerRef}
          className='sr-only focus-within:not-sr-only focus-within:flex focus-within:flex-wrap focus-within:justify-center focus-within:gap-4'
        />
      )}
    </>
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
        className={props.className}
        html={html}
        inheritTheme={props.inheritTheme !== false}
        showExternalLinks={props.showExternalLinks}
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
