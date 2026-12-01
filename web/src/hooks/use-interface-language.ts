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
import { useRouter, useRouterState } from '@tanstack/react-router'
import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

import { configureLanguageRouting } from '@/i18n/language-routing'
import { availableInterfaceLanguage } from '@/i18n/languages'
import {
  getDefaultUrlLanguage,
  isLocalizedPage,
  localizeHref,
} from '@/i18n/localized-urls'
import {
  readLanguagePreference,
  resolveInterfaceLanguage,
  subscribeLanguagePreference,
  LANGUAGE_SELECTION_EVENT,
} from '@/i18n/preference'
import { useAuthStore } from '@/stores/auth-store'

import { useStatus } from './use-status'

export function useInterfaceLanguage(): void {
  const router = useRouter()
  const publicHref = useRouterState({
    select: (state) => state.location.publicHref,
  })
  const { status } = useStatus()
  const userId = useAuthStore((state) => state.auth.user?.id)
  const { i18n } = useTranslation()
  const preference = useSyncExternalStore(
    subscribeLanguagePreference,
    readLanguagePreference,
    () => null
  )

  useEffect(() => {
    const select = (event: Event) => {
      if (
        !status ||
        !(event instanceof CustomEvent) ||
        typeof event.detail !== 'string'
      ) {
        return
      }
      const language = availableInterfaceLanguage(
        event.detail,
        status as unknown as Record<string, unknown>,
        userId,
        getDefaultUrlLanguage(status as unknown as Record<string, unknown>)
      )
      configureLanguageRouting(
        status as unknown as Record<string, unknown>,
        language
      )
      const target = localizeHref(
        router.latestLocation.publicHref,
        language,
        getDefaultUrlLanguage(status as unknown as Record<string, unknown>)
      )
      if (target !== router.latestLocation.publicHref) {
        router.history.push(target, { interfaceLanguage: language })
      }
    }
    window.addEventListener(LANGUAGE_SELECTION_EVENT, select)
    return () => window.removeEventListener(LANGUAGE_SELECTION_EVENT, select)
  }, [router, status, userId])

  useEffect(() => {
    if (!status) return
    const language = resolveInterfaceLanguage(
      publicHref,
      status as unknown as Record<string, unknown>,
      router.latestLocation.state?.interfaceLanguage || preference,
      'en',
      userId
    )
    configureLanguageRouting(
      status as unknown as Record<string, unknown>,
      language
    )
    const pathname = publicHref.split(/[?#]/)[0]
    const target = localizeHref(
      publicHref,
      language,
      getDefaultUrlLanguage(status as unknown as Record<string, unknown>)
    )
    if (
      isLocalizedPage(pathname) &&
      (target !== publicHref ||
        router.latestLocation.state?.interfaceLanguage !== language)
    ) {
      router.history.replace(target, {
        ...router.history.location.state,
        interfaceLanguage: language,
      })
      if (target !== publicHref) return
    }
    let active = true
    // Preload before committing, so a late locale download cannot undo a newer route.
    void i18n.loadLanguages(language).then(() => {
      if (active) {
        document.documentElement.lang = language
          .replace('zhCN', 'zh-CN')
          .replace('zhTW', 'zh-TW')
        void i18n.changeLanguage(language)
      }
    })
    return () => {
      active = false
    }
  }, [i18n, publicHref, preference, router, status, userId])
}
