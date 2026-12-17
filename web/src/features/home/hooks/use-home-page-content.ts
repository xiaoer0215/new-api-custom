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
import { useQuery } from '@tanstack/react-query'
import i18next from 'i18next'
import { useEffect, useState } from 'react'

import { isHttpUrl } from '@/lib/content-format'
import { handleServerError } from '@/lib/handle-server-error'

import { homePageQuery } from '../api'
import type { HomePageContentResult } from '../types'

const STORAGE_KEY = 'home_page_content'

/**
 * Hook to load and manage custom home page content
 * Supports both Markdown/HTML content and iframe URLs
 */
export function useHomePageContent(): HomePageContentResult {
  const { data, isPending, error } = useQuery(homePageQuery)
  const [cached] = useState(() => {
    if (data?.success) return null
    try {
      return localStorage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  })
  const content = data?.success ? data.data || '' : (cached ?? '')
  const isLoaded = !isPending || cached !== null

  useEffect(() => {
    if (isLoaded) document.querySelector('#initial-home-links')?.remove()
    if (error) {
      handleServerError(error, i18next.t('Failed to load home page content'))
    }
    if (!data?.success) return
    try {
      localStorage.setItem(STORAGE_KEY, content)
    } catch {
      // Storage may be disabled. The query still holds the fresh content.
    }
  }, [content, data, error, isLoaded])

  return { content, isLoaded, isUrl: isHttpUrl(content) }
}
