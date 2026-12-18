/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.
*/
import { useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

type CompensationResponse = {
  groups?: Array<{ token_id?: number }>
}

const EMPTY_IDS = new Set<number>()

export function useCompensationTokenIds(): Set<number> {
  const userID = useAuthStore((state) => state.auth.user?.id)
  const { data } = useQuery({
    queryKey: ['compensation-benefits', userID],
    enabled: Boolean(userID),
    staleTime: Infinity,
    queryFn: async () => {
      const response = await api.get('/api/user/self/compensation')
      return requireServerSuccess(response.data).data as CompensationResponse
    },
    select: (value) =>
      new Set(
        (value.groups ?? [])
          .map((group) => group.token_id)
          .filter((id): id is number => typeof id === 'number' && id > 0)
      ),
  })

  return data ?? EMPTY_IDS
}
