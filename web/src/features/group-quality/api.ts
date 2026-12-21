/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import type { Snapshot } from './quality'

type Reply<T> = { success: boolean; data: T; message?: string }

export function useGroupQuality() {
  const id = useAuthStore((s) => s.auth.user?.id)
  const { i18n } = useTranslation()
  return useQuery({
    queryKey: ['group-quality', id, i18n.language],
    enabled: !!id,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      const { data } = await api.get<Reply<Snapshot>>('/api/group_quality', {
        signal,
        // React Query owns cancellation. A remount must not reuse an aborted GET.
        disableDuplicate: true,
        skipErrorHandler: true,
      })
      const snapshot = requireServerSuccess(data).data
      if (!Array.isArray(snapshot?.groups) || !Number.isFinite(snapshot.now)) {
        throw new Error('Invalid group quality response')
      }
      return snapshot
    },
  })
}
export function useGroupSample(group: string, id: number, enabled: boolean) {
  const uid = useAuthStore((s) => s.auth.user?.id)
  return useQuery({
    queryKey: ['group-quality-svg', uid, group, id],
    enabled: !!uid && enabled,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await api.get<Reply<{ svg: string }>>(
        `/api/group_quality/svg/${id}`,
        {
          params: { group },
          signal,
          disableDuplicate: true,
          skipErrorHandler: true,
        }
      )
      return requireServerSuccess(data).data.svg
    },
  })
}
