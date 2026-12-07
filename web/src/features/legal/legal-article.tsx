import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { RichContent } from '@/components/rich-content'
import { isLikelyHtml } from '@/lib/content-format'
import { cn } from '@/lib/utils'

export function LegalArticle({
  content,
  title,
}: {
  content: string
  title: string
}) {
  const { t } = useTranslation()
  const article = useRef<HTMLElement>(null)
  const [headings, setHeadings] = useState<HTMLElement[]>([])
  const html = isLikelyHtml(content)

  useEffect(() => {
    // HTML lives inside an isolated shadow root. Index the sanitized headings
    // displayed by either renderer, including those with inline formatting.
    const root =
      article.current?.firstElementChild?.shadowRoot ?? article.current
    if (!root) return
    const sections = [...root.querySelectorAll<HTMLElement>('h1,h2,h3')].filter(
      (heading) => heading.textContent?.trim()
    )
    setHeadings(sections)
    const scrollToSection = () => {
      const match = /^#section-([1-9]\d*)$/.exec(window.location.hash)
      if (match) {
        sections[Number(match[1]) - 1]?.scrollIntoView({ block: 'start' })
      }
    }
    for (const section of sections) section.style.scrollMarginTop = '8rem'
    scrollToSection()
    window.addEventListener('hashchange', scrollToSection)
    return () => window.removeEventListener('hashchange', scrollToSection)
  }, [content])

  return (
    <div
      className={cn(
        'grid items-start gap-8',
        headings.length > 0 && 'xl:grid-cols-[minmax(0,1fr)_10rem]'
      )}
    >
      <article
        ref={article}
        aria-label={title}
        className='legal-document-surface min-w-0 [overflow-wrap:anywhere]'
      >
        <RichContent
          mode={html ? 'html' : 'markdown'}
          htmlVariant='isolated'
          content={content}
        />
      </article>
      {headings.length > 0 && (
        <nav
          aria-label={t('Index')}
          className='sticky top-20 hidden max-h-[calc(100dvh-6rem)] overflow-y-auto border-l pl-4 xl:block'
        >
          <h2 className='mb-3 text-sm font-semibold'>{t('Index')}</h2>
          {headings.map((heading, index) => (
            <a
              key={`${heading.textContent}-${index + 1}`}
              href={`#section-${index + 1}`}
              onClick={() => heading.scrollIntoView({ block: 'start' })}
              className='text-muted-foreground hover:text-foreground block py-1.5 text-sm [overflow-wrap:anywhere]'
            >
              {heading.textContent}
            </a>
          ))}
        </nav>
      )}
    </div>
  )
}
