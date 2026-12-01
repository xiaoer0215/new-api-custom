import { useRouter, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { LanguageSwitcher } from '@/components/language-switcher'
import { ThemeSwitch } from '@/components/theme-switch'
import { useTheme } from '@/context/theme-provider'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import { normalizeSiteAssetUrl } from '@/lib/site-asset-url'
import { useAuthStore } from '@/stores/auth-store'

export function Documentation() {
  const { t, i18n } = useTranslation()
  const router = useRouter()
  const location = useRouterState({ select: (state) => state.location })
  const { status } = useStatus()
  const user = useAuthStore((state) => state.auth.user)
  const frame = useRef<HTMLIFrameElement>(null)
  const { systemName, logo } = useSystemConfig()
  const { resolvedTheme } = useTheme()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    const element = frame.current
    if (!element) return
    function translate(event: Event) {
      const entry = (
        event as CustomEvent<{ locale: string; text: string; value?: string }>
      ).detail
      entry.value = i18n.getResource(entry.locale, 'translation', entry.text)
    }
    element.addEventListener('docs-translate', translate)
    function sidebarToggle(event: Event) {
      const { open } = (event as CustomEvent<{ open: boolean }>).detail
      setSidebarOpen(open)
    }
    element.addEventListener('docs-sidebar-toggle', sidebarToggle)
    function navigate(event: Event) {
      const { href, replace } = (
        event as CustomEvent<{ href: string; replace: boolean }>
      ).detail
      if (!href.startsWith('/') || href.startsWith('//')) return
      void router.navigate({ href, replace, resetScroll: false })
    }
    element.addEventListener('docs-navigate', navigate)
    return () => {
      element.removeEventListener('docs-navigate', navigate)
      element.removeEventListener('docs-translate', translate)
      element.removeEventListener('docs-sidebar-toggle', sidebarToggle)
    }
  }, [router, i18n])

  return (
    <>
      <div
        className={
          sidebarOpen
            ? 'pointer-events-none fixed top-14 left-4 z-20 flex h-10 w-[15rem] items-center justify-end gap-1 px-1 sm:hidden [&_button]:pointer-events-auto [&_button]:rounded-[0.4rem]'
            : 'bg-background fixed top-0 right-3 z-20 flex h-14 items-center gap-1 px-1 sm:right-5 [&_button]:rounded-[0.4rem]'
        }
      >
        {!status?.hide_language_switcher && <LanguageSwitcher compact />}
        <ThemeSwitch />
      </div>
      {/* oxlint-disable-next-line react/iframe-missing-sandbox -- The first-party docs iframe requires same-origin router and theme integration. */}
      <iframe
        ref={frame}
        title={t('Docs')}
        src='/sub2api-docs/document.html'
        className='bg-background fixed inset-0 z-10 block h-dvh w-full border-0'
        allow='clipboard-write'
        data-route={location.href}
        data-prefix={window.location.pathname.replace(/\/docs\/?$/, '')}
        data-language={normalizeInterfaceLanguage(i18n.language)}
        data-theme={resolvedTheme}
        data-site-name={systemName}
        data-site-logo={normalizeSiteAssetUrl(logo)}
        data-authenticated={!!user}
        data-admin={(user?.role ?? 0) >= 10}
        data-api-base={
          typeof status?.server_address === 'string'
            ? status.server_address
            : ''
        }
      />
    </>
  )
}
