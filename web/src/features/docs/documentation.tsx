import { useRouter, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitch } from '@/components/theme-switch'
import { useTheme } from '@/context/theme-provider'
import type { PricingData } from '@/features/pricing/types'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import { api } from '@/lib/api'
import { normalizeSiteAssetUrl } from '@/lib/site-asset-url'
import { useAuthStore } from '@/stores/auth-store'

import { DocsTokenControls } from './docs-token-controls'

export function Documentation({ connect = false }: { connect?: boolean } = {}) {
  const { t, i18n } = useTranslation()
  const router = useRouter()
  const location = useRouterState({ select: (state) => state.location })
  const { status } = useStatus()
  const user = useAuthStore((state) => state.auth.user)
  const frame = useRef<HTMLIFrameElement>(null)
  const { systemName, logo, hasCustomLogo } = useSystemConfig()
  const { resolvedTheme } = useTheme()

  useEffect(() => {
    const element = frame.current
    if (!element) return
    // The first-party guide runs in its own document, outside the CSS cascade.
    function syncTheme() {
      const root = frame.current?.contentDocument?.documentElement
      if (!root) return
      const theme = getComputedStyle(document.body)
      for (const token of [
        'primary',
        'primary-foreground',
        'background',
        'card',
        'foreground',
        'muted',
        'muted-foreground',
        'sidebar',
        'border',
        'ui-radius',
        'font-ui-sans',
      ]) {
        root.style.setProperty(
          `--site-${token}`,
          theme.getPropertyValue(`--${token}`)
        )
      }
      root.dataset.siteTheme = 'true'
    }
    const observer = new MutationObserver(syncTheme)
    observer.observe(document.body, {
      attributeFilter: [
        'data-theme-preset',
        'data-theme-accent',
        'data-theme-radius',
      ],
    })
    observer.observe(document.documentElement, { attributeFilter: ['class'] })
    element.addEventListener('load', syncTheme)
    syncTheme()

    function translate(event: Event) {
      const entry = (
        event as CustomEvent<{ locale: string; text: string; value?: string }>
      ).detail
      entry.value = i18n.getResource(entry.locale, 'translation', entry.text)
    }
    element.addEventListener('docs-translate', translate)
    function navigate(event: Event) {
      const { href, replace } = (
        event as CustomEvent<{ href: string; replace: boolean }>
      ).detail
      if (!href.startsWith('/') || href.startsWith('//')) return
      void router.navigate({ href, replace, resetScroll: false })
    }
    element.addEventListener('docs-navigate', navigate)
    async function pricing(event: Event) {
      const { signal, done } = (
        event as CustomEvent<{
          signal: AbortSignal
          done: (rows: PricingData['data']) => void
        }>
      ).detail
      try {
        const response = await api.get<PricingData>('/api/pricing', {
          signal,
          skipErrorHandler: true,
        })
        done(response.data.data ?? [])
      } catch {
        done([])
      }
    }
    element.addEventListener('docs-pricing', pricing)
    return () => {
      observer.disconnect()
      element.removeEventListener('load', syncTheme)
      element.removeEventListener('docs-pricing', pricing)
      element.removeEventListener('docs-navigate', navigate)
      element.removeEventListener('docs-translate', translate)
    }
  }, [router, i18n, user?.id])

  return (
    <>
      {!connect && (
        <div className='fixed top-0 right-1 z-20 flex h-[3.25rem] items-center gap-1 px-1 lg:right-5 lg:h-14 [&_button]:rounded-lg'>
          {!status?.hide_language_switcher && <LanguageSwitcher compact />}
          <ThemeSwitch />
        </div>
      )}
      {/* oxlint-disable-next-line react/iframe-missing-sandbox -- The first-party docs iframe requires same-origin router and theme integration. */}
      <iframe
        key={`guide-${user?.id ?? 'guest'}`}
        ref={frame}
        title={connect ? t('Connection guides') : t('Docs')}
        src='/sub2api-docs/guide.html'
        className={
          connect
            ? 'bg-background block h-full min-h-0 w-full flex-1 border-0'
            : 'bg-background fixed inset-0 z-10 block h-dvh w-full border-0'
        }
        allow='clipboard-write'
        data-route={location.href}
        data-connect={connect ? 'true' : undefined}
        data-prefix={window.location.pathname.replace(
          /\/(?:docs|connect\/[^/]+)\/?$/,
          ''
        )}
        data-language={normalizeInterfaceLanguage(i18n.language)}
        data-theme={resolvedTheme}
        data-site-name={systemName}
        data-site-logo={normalizeSiteAssetUrl(logo)}
        data-site-custom-logo={hasCustomLogo}
        data-authenticated={!!user}
        data-admin={(user?.role ?? 0) >= 10}
        data-show-client-downloads={status?.show_client_downloads === true}
        data-balance-empty={user?.quota === 0}
        data-api-base={window.location.origin}
      />
      {user && <DocsTokenControls key={user.id} frame={frame} />}
    </>
  )
}
