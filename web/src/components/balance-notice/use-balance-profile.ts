/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useQuery } from '@tanstack/react-query'

import { getUserProfile } from '@/features/profile/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

export function useBalanceProfile(refreshOnEntry = false) {
  const userId = useAuthStore((s) => s.auth.user?.id)
  return useQuery({
    queryKey: ['balance-profile', userId],
    enabled: Boolean(userId),
    // The banner and lazy wallet page can mount a few frames apart. Reuse
    // their initial request, then refresh on wallet entry or a balance event.
    staleTime: refreshOnEntry ? 5000 : Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async () => {
      const profile = requireServerSuccess(await getUserProfile()).data
      return profile?.id === userId ? (profile ?? null) : null
    },
  })
}
