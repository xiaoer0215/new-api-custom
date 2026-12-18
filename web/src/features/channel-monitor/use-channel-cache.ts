import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'

import { monitorRefresh } from './refresh'
import type { ApiResponse } from './types'

type Usage = { read: number; input: number }
type Report = Record<string, Record<number, Usage>>
export function useChannelCache(enabled: boolean) {
  const { i18n } = useTranslation()
  const [period, setPeriod] = useState('today')
  const query = useQuery({
    enabled,
    queryKey: ['channel-monitor-cache'],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Report>>(
        '/api/channel_monitor/cache-usage'
      )
      if (!data.success || !data.data?.today) throw new Error('cache-usage')
      return data.data
    },
    retry: false,
    ...monitorRefresh,
  })
  const usage = query.data?.[period] ?? {}
  const locale = toIntlLocale(i18n.language)
  const rate = (v?: Usage) =>
    v?.input
      ? (v.read / v.input).toLocaleString(locale, {
          style: 'percent',
          minimumFractionDigits: 1,
          maximumFractionDigits: 2,
        })
      : '—'
  const tokens = (v?: Usage) =>
    v?.input
      ? `${v.read.toLocaleString(locale)} / ${v.input.toLocaleString(locale)}`
      : '—'
  return { period, setPeriod, query, usage, rate, tokens }
}
