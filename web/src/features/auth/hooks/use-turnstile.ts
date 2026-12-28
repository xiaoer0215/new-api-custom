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
import i18next from 'i18next'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'

import { useStatus } from '@/hooks/use-status'

/**
 * Hook for managing Turnstile verification
 */
export function useTurnstile(
  scope:
    | 'login_register'
    | 'login_challenge'
    | 'account_security'
    | 'checkin' = 'login_register'
) {
  const { status } = useStatus()
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileWidgetKey, setTurnstileWidgetKey] = useState(0)
  const clearToken = useCallback(() => setTurnstileToken(''), [])
  const resetTurnstile = useCallback(() => {
    clearToken()
    setTurnstileWidgetKey((current) => current + 1)
  }, [clearToken])

  // A challenge returned by the login API also covers temporary host protection.
  // It takes precedence over the cached, site-wide login policy.
  const isTurnstileEnabled =
    scope === 'login_challenge' ||
    ((status?.turnstile_check ?? status?.data?.turnstile_check ?? false) &&
      status?.turnstile_scopes?.[scope] !== false)
  const siteKey =
    status?.turnstile_site_key ?? status?.data?.turnstile_site_key ?? ''
  const turnstileReady =
    !isTurnstileEnabled || Boolean(siteKey && turnstileToken)

  // Siteverify can consume the token even when the operation that follows fails.
  const consumeTurnstileToken = (): string | null => {
    if (!isTurnstileEnabled) return ''
    if (!turnstileReady) {
      toast.info(
        i18next.t('Please wait a moment, human check is initializing...')
      )
      return null
    }
    resetTurnstile()
    return turnstileToken
  }

  return {
    isTurnstileEnabled,
    turnstileReady,
    turnstileWidgetKey,
    turnstileProps: {
      siteKey,
      onVerify: setTurnstileToken,
      onExpire: clearToken,
    },
    consumeTurnstileToken,
    resetTurnstile,
  }
}
