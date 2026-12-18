/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useQuery } from '@tanstack/react-query'

import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { getSelfSubscriptionFull } from '../api'

export function useSelfSubscriptions(enabled = true) {
  const userId = useAuthStore((s) => s.auth.user?.id)
  return useQuery({
    queryKey: ['balance-subscriptions', userId],
    enabled,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const result = requireServerSuccess(await getSelfSubscriptionFull())
      if (!result.data || !Array.isArray(result.data.subscriptions)) {
        throw new Error('Missing subscription account data')
      }
      return result.data
    },
  })
}
