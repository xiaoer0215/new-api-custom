/*
Copyright (C) 2023-2026 QuantumNous
*/
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { PriceChange } from './use-price-activity'

const emptyHistory: PriceChange[] = []

export function usePricingHistory(revision: unknown) {
  const { data } = useQuery({
    queryKey: ['pricing-sketch-model-history', revision],
    queryFn: async () => {
      const response = await api.get<{
        success: boolean
        data?: PriceChange[]
      }>('/api/pricing/history')
      return requireServerSuccess(response.data).data ?? emptyHistory
    },
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  })
  return data ?? emptyHistory
}
