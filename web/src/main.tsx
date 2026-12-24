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
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import i18n from 'i18next'
import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'

import { homePageQuery } from '@/features/home/api'
import { languageRewrite } from '@/i18n/language-routing'
import { parseLocalizedPath } from '@/i18n/localized-urls'
import { installBuildMetadata } from '@/lib/build-metadata'
import {
  getResolvedDocumentTitle,
  notifySystemTitleSourceChanged,
} from '@/lib/document-title'
import { applyFaviconToDom } from '@/lib/dom-utils'
import '@/lib/dayjs'
import { initializeFrontendCache } from '@/lib/frontend-cache'
import { createAppQueryClient } from '@/lib/query-client'
import {
  hydrateCachedStatus,
  readCachedStatus,
  statusQueryOptions,
} from '@/lib/status-query'

import { DirectionProvider } from './context/direction-provider'
import { SiteThemeProvider } from './context/site-theme-provider'
import { ThemeProvider } from './context/theme-provider'
import './i18n/config'
// Generated Routes
import { routeTree } from './routeTree.gen'

// Styles
import './styles/index.css'

// Ensure VChart theme is initialized before any chart mounts (prevents white default theme flash)
// VChart theme is driven by our ThemeProvider (html.light/html.dark) via per-chart `theme` prop.
initializeFrontendCache()
installBuildMetadata()

function updateBootScreenLanguage() {
  const bootStatus = document.querySelector<HTMLElement>('.app-boot-status')
  if (bootStatus) bootStatus.textContent = i18n.t('Loading...')
}

if (i18n.isInitialized) {
  updateBootScreenLanguage()
} else {
  i18n.on('initialized', updateBootScreenLanguage)
}

const CHUNK_RELOAD_KEY = 'newapi:chunk-reload-at'
const CHUNK_RELOAD_INTERVAL_MS = 30_000

function isChunkLoadFailure(reason: unknown) {
  const error = reason instanceof Error ? reason : undefined
  const message =
    error?.message || (typeof reason === 'string' ? reason : String(reason))
  return (
    error?.name === 'ChunkLoadError' ||
    /Loading chunk \d+ failed/i.test(message) ||
    /ChunkLoadError/i.test(message) ||
    /ERR_CACHE_READ_FAILURE/i.test(message)
  )
}

function reloadAfterChunkLoadFailure(reason: unknown) {
  if (!isChunkLoadFailure(reason)) return
  const now = Date.now()
  try {
    const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0)
    if (now - lastReload < CHUNK_RELOAD_INTERVAL_MS) return
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now))
  } catch {
    /* empty */
  }
  window.location.reload()
}

window.addEventListener('unhandledrejection', (event) => {
  reloadAfterChunkLoadFailure(event.reason)
})

window.addEventListener('error', (event) => {
  reloadAfterChunkLoadFailure(event.error || event.message)
})

const queryClient = createAppQueryClient(() => {
  void router.navigate({ to: '/500' })
})

// Restore the public status snapshot before the router's first guard runs.
// This keeps a hard refresh from waiting for branding and navigation metadata
// while the same endpoint revalidates in the background.
const hydratedStatus = hydrateCachedStatus(queryClient)
if (hydratedStatus) {
  // Keep the first paint fast while still checking for changed branding and
  // navigation switches immediately after the shell is available.
  void queryClient
    .fetchQuery({
      ...statusQueryOptions,
      staleTime: 0,
      meta: { errorToast: false },
    })
    .catch(() => undefined)
}

// Start the public home page in parallel with setup and status checks.
if (parseLocalizedPath(window.location.pathname).pathname === '/') {
  void queryClient.prefetchQuery(homePageQuery)
  void import('@/features/home').catch(reloadAfterChunkLoadFailure)
}

// Create a new router instance
const router = createRouter({
  rewrite: languageRewrite,
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent',
  defaultPreloadStaleTime: 0,
})

// Register the router instance for type safety
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

function applyBrowserTranslationSetting(status: Record<string, unknown>) {
  const disabled = Boolean(status.browser_translate_disabled)
  const root = document.querySelector<HTMLElement>('#root')
  const meta = document.querySelector('meta[name="google"]')
  if (root) {
    if (disabled) {
      root.setAttribute('translate', 'no')
      root.classList.add('notranslate')
    } else {
      root.removeAttribute('translate')
      root.classList.remove('notranslate')
    }
  }
  if (meta) meta.setAttribute('content', disabled ? 'notranslate' : 'translate')
}

// Render the app
const rootElement = document.querySelector<HTMLElement>('#root')
if (!rootElement) {
  throw new Error('Root element not found')
}

function dismissBootScreen() {
  const bootScreen = document.querySelector<HTMLElement>('#app-boot-screen')
  if (!bootScreen) return
  bootScreen.classList.add('is-leaving')
  window.setTimeout(() => bootScreen.remove(), 220)
}
const bootScreenFallbackTimer = window.setTimeout(dismissBootScreen, 10_000)
// Set document.title and favicon from cached status, then refresh from network
;(function initSystemBranding() {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    const apply = (systemName: string, subtitle: string) => {
      const name = getResolvedDocumentTitle(
        '',
        systemName,
        window.location.pathname === '/' ? subtitle : ''
      )
      document.title = name
      const metaTitle = document.querySelector(
        'meta[name="title"]'
      ) as HTMLMetaElement | null
      if (metaTitle) metaTitle.setAttribute('content', name)
      const ogTitle = document.querySelector(
        'meta[property="og:title"]'
      ) as HTMLMetaElement | null
      if (ogTitle) ogTitle.setAttribute('content', name)
      const twitterTitle = document.querySelector(
        'meta[name="twitter:title"]'
      ) as HTMLMetaElement | null
      if (twitterTitle) twitterTitle.setAttribute('content', name)
      notifySystemTitleSourceChanged()
    }
    const cached = readCachedStatus()
    if (cached?.system_name) {
      apply(String(cached.system_name), String(cached.system_subtitle || ''))
    }
    if (cached) {
      applyBrowserTranslationSetting(cached)
    }
    if (cached?.favicon || cached?.logo) {
      applyFaviconToDom((cached.favicon || cached.logo) as string)
    }

    queryClient
      .ensureQueryData(statusQueryOptions)
      .then((s) => {
        if (!s) return
        if (s?.system_name) {
          apply(String(s.system_name), String(s.system_subtitle || ''))
        }
        applyBrowserTranslationSetting(s)
        if (s?.favicon || s?.logo) {
          applyFaviconToDom((s.favicon || s.logo) as string)
        }
      })
      .catch(() => {
        /* empty */
      })
  } catch {
    /* empty */
  }
})()
if (!rootElement.innerHTML) {
  const initialLinks = document.querySelector('#initial-home-links')
  if (initialLinks) {
    const unsubscribe = router.subscribe('onResolved', ({ toLocation }) => {
      if (
        parseLocalizedPath(toLocation.pathname).pathname !== '/' ||
        !initialLinks.isConnected
      ) {
        initialLinks.remove()
        unsubscribe()
      }
    })
  }
  let bootScreenFrame = 0
  const unsubscribeBootScreen = router.subscribe('onResolved', () => {
    window.cancelAnimationFrame(bootScreenFrame)
    bootScreenFrame = window.requestAnimationFrame(() => {
      window.clearTimeout(bootScreenFallbackTimer)
      dismissBootScreen()
      unsubscribeBootScreen()
    })
  })
  const root = ReactDOM.createRoot(rootElement)
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <SiteThemeProvider>
          <ThemeProvider>
            <DirectionProvider>
              <RouterProvider router={router} />
            </DirectionProvider>
          </ThemeProvider>
        </SiteThemeProvider>
      </QueryClientProvider>
    </StrictMode>
  )
} else {
  window.clearTimeout(bootScreenFallbackTimer)
  dismissBootScreen()
}
