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
import { ShieldAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useAuthStore } from '@/stores/auth-store'

const DEFAULT_NOTICE_KEY =
  'You have triggered the platform risk control. Some features are temporarily suspended. Please contact customer support.'

/**
 * Resolves the restriction notice for the current locale.
 *
 * Chinese locales use the administrator-authored Chinese copy (Traditional
 * falls back to Simplified; Simplified falls back to the default). Every other
 * locale uses the English copy, which is also what API callers receive.
 */
export function useRestrictionNotice(): string {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((state) => state.auth.user)

  if (!user?.access_restricted) return ''

  const lang = (i18n.language || '').toLowerCase()
  if (
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-hant')
  ) {
    return (
      user.restriction_message_zh_tw ||
      user.restriction_message_zh ||
      t(DEFAULT_NOTICE_KEY)
    )
  }
  if (lang.startsWith('zh')) {
    return user.restriction_message_zh || t(DEFAULT_NOTICE_KEY)
  }
  return user.restriction_message_en || t(DEFAULT_NOTICE_KEY)
}

/**
 * Site-wide notice for accounts restricted by platform risk control. Rendered
 * from the authenticated layout so it appears on every console page.
 */
export function RestrictionNoticeBanner() {
  const notice = useRestrictionNotice()
  if (!notice) return null
  return (
    <div className='restriction-notice' role='alert'>
      <ShieldAlert aria-hidden='true' />
      <span>{notice}</span>
    </div>
  )
}
