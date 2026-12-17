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
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { HomeBackdrop } from '@/components/home-navigation-contrast'
import { HtmlContent } from '@/components/html-content'
import { Footer } from '@/components/layout/components/footer'
import { PublicLayout } from '@/components/layout/components/public-layout'
import { useStatus } from '@/hooks/use-status'
import { getDefaultUrlLanguage, localizeHref } from '@/i18n/localized-urls'
import { isLikelyHtml } from '@/lib/content-format'
import { getDocsUrl } from '@/lib/docs-url'
import { useAuthStore } from '@/stores/auth-store'

import { CTA, Features, Hero, HowItWorks, Stats } from './components'
import { HomePartnerLinks } from './components/home-partner-links'
import { HomePending } from './components/home-pending'
import { useHomePageContent } from './hooks'

const Markdown = lazy(() =>
  import('@/components/ui/markdown').then((module) => ({
    default: module.Markdown,
  }))
)

export function Home() {
  const { i18n, t } = useTranslation()
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [logoBackdrop, setLogoBackdrop] = useState<HomeBackdrop>()
  const { auth } = useAuthStore()
  const isAuthenticated = !!auth.user
  const { content, isLoaded, isUrl } = useHomePageContent()
  const { status } = useStatus()
  const defaultLanguage = getDefaultUrlLanguage(status ?? {})
  const rewriteHref = useCallback(
    (href: string) => localizeHref(href, i18n.language, defaultLanguage),
    [defaultLanguage, i18n.language]
  )

  const syncIframePreferences = useCallback(() => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        { lang: i18n.language },
        '*'
      )
    } catch {
      // Cross-origin frames may reject access while navigating.
    }
  }, [i18n.language])

  useEffect(() => {
    if (isUrl) {
      syncIframePreferences()
    }
  }, [isUrl, syncIframePreferences])

  if (!isLoaded) {
    return (
      <PublicLayout
        showMainContainer={false}
        customHomepage
        headerProps={{ showLanguageSwitcher: true }}
      >
        <HomePending />
      </PublicLayout>
    )
  }

  if (content) {
    if (isUrl) {
      return (
        <PublicLayout
          showMainContainer={false}
          customHomepage
          headerProps={{ showLanguageSwitcher: true }}
        >
          {/*
            allow-top-navigation-by-user-activation: the custom home page URL is
            admin-configured (trusted); this lets its target="_top" nav/menu links
            navigate the top-level window on user click. The default sandbox blocks
            this on desktop, while some mobile browsers allow it via allow-popups,
            causing inconsistent behavior. This token only permits user-activated
            top-level navigation and does NOT grant same-origin access.
          */}
          <iframe
            ref={iframeRef}
            src={content}
            className='custom-home-content h-screen w-full border-none'
            title={t('Custom Home Page')}
            sandbox='allow-forms allow-popups allow-popups-to-escape-sandbox allow-scripts allow-top-navigation-by-user-activation'
            onLoad={syncIframePreferences}
          />
        </PublicLayout>
      )
    }

    const contentIsHtml = isLikelyHtml(content)

    if (contentIsHtml) {
      return (
        <PublicLayout
          showMainContainer={false}
          customHomepage
          headerProps={{
            showLanguageSwitcher: true,
            logoBackdrop,
          }}
        >
          <HtmlContent
            onLogoBackdropChange={setLogoBackdrop}
            variant='isolated'
            inheritTheme={false}
            docsUrl={getDocsUrl(status?.docs_link)}
            rewriteHref={rewriteHref}
            content={content}
            className='custom-home-content'
          />
          <HomePartnerLinks content={content} />
        </PublicLayout>
      )
    }

    return (
      <PublicLayout customHomepage headerProps={{ showLanguageSwitcher: true }}>
        <div className='mx-auto max-w-6xl px-4 py-8'>
          <Suspense fallback={<HomePending />}>
            <Markdown rewriteHref={rewriteHref} className='custom-home-content'>
              {content}
            </Markdown>
          </Suspense>
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout
      showMainContainer={false}
      headerProps={{ showLanguageSwitcher: true }}
    >
      <Hero isAuthenticated={isAuthenticated} />
      <Stats />
      <Features />
      <HowItWorks />
      <CTA isAuthenticated={isAuthenticated} />
      <Footer />
    </PublicLayout>
  )
}
