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
import { useTranslation } from 'react-i18next'

import { getPublicContacts } from '@/features/dashboard/lib/contact-methods'
import { useStatus } from '@/hooks/use-status'

import type { AnnouncementItem, ApiInfoItem, FAQItem } from '../types'

/**
 * Get specific list from status data
 */
export function useStatusData<T = unknown>(
  enabledKey: string,
  dataKey: string
): { items: T[]; loading: boolean } {
  const { status, loading } = useStatus()
  const enabled = status ? status[enabledKey] !== false : false
  const items = (enabled ? status?.[dataKey] || [] : []) as T[]

  return { items, loading }
}

/**
 * Get API info list
 */
export function useApiInfo() {
  return useStatusData<ApiInfoItem>('api_info_enabled', 'api_info')
}

/**
 * Get announcements list
 */
export function useAnnouncements() {
  const { status, loading, isPlaceholderData } = useStatus()
  const { i18n } = useTranslation()
  const enabled = status ? status.announcements_enabled !== false : false
  const lang = String(
    i18n.resolvedLanguage || i18n.language || ''
  ).toLowerCase()
  const localizedKey = lang.startsWith('zh')
    ? 'announcements_zh_tw'
    : 'announcements_en'
  const localized = (status?.[localizedKey] || []) as AnnouncementItem[]
  const fallback = (status?.announcements || []) as AnnouncementItem[]
  const source = localized.length > 0 ? localized : fallback
  const items = enabled
    ? [...source]
        .sort(
          (a, b) =>
            new Date(b.publishDate || '').getTime() -
            new Date(a.publishDate || '').getTime()
        )
        .slice(0, 20)
    : []
  return { items, loading: loading || isPlaceholderData }
}

/**
 * Get FAQ list
 */
export function useFAQ() {
  return useStatusData<FAQItem>('faq_enabled', 'faq')
}

/**
 * Get dashboard content panel visibility
 */
export function useDashboardContentVisibility() {
  const { status } = useStatus()
  const hasStatus = Boolean(status)

  return {
    apiInfo: hasStatus && status?.api_info_enabled !== false,
    announcements: hasStatus && status?.announcements_enabled !== false,
    contact: getPublicContacts(status).length > 0,
    faq: hasStatus && status?.faq_enabled !== false,
    uptimeKuma: hasStatus && status?.uptime_kuma_enabled !== false,
  }
}
