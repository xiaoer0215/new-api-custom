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
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import {
  createRootRouteWithContext,
  Outlet,
  redirect,
  useNavigate,
} from '@tanstack/react-router'
import { useEffect } from 'react'

import { CookieConsent } from '@/components/cookie-consent'
import { NavigationProgress } from '@/components/navigation-progress'
import { Toaster } from '@/components/ui/sonner'
import { ThemeCustomizationProvider } from '@/context/theme-customization-provider'
import { saveAffiliateCode } from '@/features/auth/lib/storage'
import { TopNoticeAnnouncementController } from '@/features/dashboard/components/overview/top-notice-announcement-controller'
import { GeneralError } from '@/features/errors/general-error'
import { NotFoundError } from '@/features/errors/not-found-error'
import { HomePending } from '@/features/home/components/home-pending'
import { getSetupStatus } from '@/features/setup/api'
import { SiteUpdateNotice } from '@/features/system-update/site-update-notice'
import { useInterfaceLanguage } from '@/hooks/use-interface-language'
import { useSystemConfig } from '@/hooks/use-system-config'
import { configureLanguageRouting } from '@/i18n/language-routing'
import {
  getDefaultUrlLanguage,
  isLocalizedPage,
  localizeHref,
  parseLocalizedPath,
} from '@/i18n/localized-urls'
import {
  readLanguagePreference,
  resolveInterfaceLanguage,
} from '@/i18n/preference'
import { api } from '@/lib/api'
import {
  bootstrapAuthentication,
  clearAuthenticatedClientState,
  clearAuthentication,
  resolveAuthentication,
} from '@/lib/auth-session'
import { subscribeAuthSessionEvents } from '@/lib/auth-session-sync'
import { useLocalizedDocumentTitle } from '@/lib/document-title'
import { resolveLegacyRoute } from '@/lib/legacy-route'
import { readCachedStatus, statusQueryOptions } from '@/lib/status-query'
import { getWebRegionRedirect } from '@/lib/web-region'
import { useAuthStore } from '@/stores/auth-store'

function RootComponent() {
  const visitUserID = useAuthStore((state) => state.auth.user?.id)
  useEffect(() => {
    if (!visitUserID) return
    const timer = window.setTimeout(() => {
      void api
        .post('/api/user/self/site-visit', undefined, {
          skipErrorHandler: true,
        })
        .catch(() => {})
    }, 0)
    return () => window.clearTimeout(timer)
  }, [visitUserID])
  const { data: siteStatus } = useQuery({
    ...statusQueryOptions,
    select: (status) => ({
      site_corner_radius: status?.site_corner_radius,
      version: status?.version,
    }),
    refetchInterval: 60000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  // Load system configuration (logo, system name, etc.) from backend
  useSystemConfig({ autoLoad: true })
  useInterfaceLanguage()
  useLocalizedDocumentTitle()

  useEffect(() => {
    const aff = new URLSearchParams(window.location.search).get('aff')?.trim()
    if (aff) {
      saveAffiliateCode(aff)
    }
  }, [])

  useEffect(
    () =>
      useAuthStore.subscribe((state, previousState) => {
        const sid = state.auth.session?.sid
        const previousSID = previousState.auth.session?.sid
        if (sid !== previousSID) {
          queryClient.clear()
        }
      }),
    [queryClient]
  )

  useEffect(
    () =>
      subscribeAuthSessionEvents((event) => {
        const currentSID = useAuthStore.getState().auth.session?.sid

        if (event.kind === 'authenticated') {
          if (event.sid === currentSID) return
          if (currentSID) {
            clearAuthentication(false)
          }
          window.location.reload()
          return
        }

        if (currentSID && event.sid === currentSID) {
          clearAuthenticatedClientState(queryClient, false)
          void navigate({ to: '/sign-in', replace: true })
        }
      }),
    [navigate, queryClient]
  )

  return (
    <ThemeCustomizationProvider siteRadius={siteStatus?.site_corner_radius}>
      <NavigationProgress />
      <Outlet />
      <TopNoticeAnnouncementController />
      <CookieConsent />
      <SiteUpdateNotice serverVersion={siteStatus?.version} />
      <Toaster closeButton duration={3000} position='top-center' />
    </ThemeCustomizationProvider>
  )
}

// Cache the completed setup check across navigations and page reloads.

function getSetupStatusFromCache(): boolean {
  try {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem(SETUP_CHECKED_KEY) === 'true'
    }
  } catch {
    /* empty */
  }
  return false
}

const SETUP_CHECKED_KEY = 'setup_status_checked'
let setupStatusChecked = getSetupStatusFromCache()

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  // 应用初始化与路由解析前统一校验会话
  beforeLoad: async ({ location, context, preload, matches }) => {
    const regionReturnTo = getWebRegionRedirect(location.publicHref)
    if (regionReturnTo !== null) {
      throw redirect({
        to: '/region-blocked',
        search: { returnTo: regionReturnTo },
        replace: true,
      })
    }
    const legacyTarget = resolveLegacyRoute(location.href)

    const pathname = location?.pathname || ''
    const siteStatusRequest = context.queryClient
      .ensureQueryData(statusQueryOptions)
      .catch(() => readCachedStatus())
    const needsSetupCheck =
      !setupStatusChecked && !pathname.startsWith('/setup')
    // Public pages should render from the cached shell without waiting for a
    // refresh-cookie round trip. The protected layout performs its own
    // authoritative check before rendering. Keep the auth-page redirect
    // behaviour by resolving sessions on sign-in and sign-up as well.
    const requiresAuthBootstrap = matches.some((match) =>
      match.routeId === '/_authenticated'
    )
    const isAuthEntry = matches.some((match) =>
      match.routeId === '/(auth)/sign-in' || match.routeId === '/(auth)/sign-up'
    )
    const authBootstrap =
      requiresAuthBootstrap || isAuthEntry
        ? bootstrapAuthentication()
        : Promise.resolve(null)

    // 只检�?setup 状态（如果需要）
    if (needsSetupCheck) {
      const [status] = await Promise.all([
        getSetupStatus().catch((error) => {
          if (import.meta.env.DEV) {
            // eslint-disable-next-line no-console
            console.warn('[root.beforeLoad] setup status check failed', error)
          }
          return null
        }),
        authBootstrap,
      ])

      if (status?.success && status.data) {
        if (!status.data.status) {
          throw redirect({ to: '/setup' })
        }
        setupStatusChecked = true
      }
    } else {
      await authBootstrap
    }
    const siteStatus = (await siteStatusRequest) || {}
    // A missing session hint is not proof of being signed out. Resolve the
    // actual account before applying ID-based language restrictions.
    if (
      Number(siteStatus.hide_language_from_user_id) > 0 &&
      !useAuthStore.getState().auth.user
    ) {
      await resolveAuthentication()
    }
    if (siteStatus && isLocalizedPage(location.pathname)) {
      const language = resolveInterfaceLanguage(
        location.publicHref,
        siteStatus,
        location.state.interfaceLanguage || readLanguagePreference(),
        'en',
        useAuthStore.getState().auth.user?.id
      )
      if (!preload) configureLanguageRouting(siteStatus, language)
      const target = localizeHref(
        legacyTarget ?? location.publicHref,
        language,
        getDefaultUrlLanguage(siteStatus)
      )
      if (target !== location.publicHref) {
        throw redirect({
          href: target,
          replace: true,
          state: (previous) => ({ ...previous, interfaceLanguage: language }),
        })
      }
    }
  },
  pendingMs: 150,
  pendingMinMs: 0,
  pendingComponent: () =>
    parseLocalizedPath(window.location.pathname).pathname === '/' ? (
      <HomePending />
    ) : null,
  component: RootComponent,
  notFoundComponent: NotFoundError,
  errorComponent: GeneralError,
})
