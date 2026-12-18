/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { getPublicPlans } from '../api'
import { activeMemberSubscriptions, isMemberPlan, isProGroup } from '../lib/membership'

import { useSelfSubscriptions } from './use-self-subscriptions'

export function useSubscriptionPlans(enabled = true) {
  const userId = useAuthStore((state) => state.auth.user?.id)
  return useQuery({
    queryKey: ['subscription-plans', userId],
    enabled,
    queryFn: async () => requireServerSuccess(await getPublicPlans()).data ?? [],
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  })
}

export function useMembership(group?: string, includeOffers = false) {
  const memberGroup = isProGroup(group)
  const account = useSelfSubscriptions(includeOffers || memberGroup)
  // The header reuses the balance notice query. Regular accounts need no catalog request.
  const catalog = useSubscriptionPlans(
    includeOffers || (memberGroup && Boolean(account.data?.subscriptions.length))
  )
  const memberPlans = useMemo(
    () => (catalog.data ?? []).filter((item) => item.plan?.enabled && isMemberPlan(item))
      .sort(({ plan: a }, { plan: b }) =>
        (a.sort_order || 0) - (b.sort_order || 0) ||
        a.price_amount - b.price_amount || a.id - b.id
      ),
    [catalog.data]
  )
  const memberPlanIds = useMemo(() => new Set(memberPlans.map(({ plan }) => plan.id)), [memberPlans])
  const current = useMemo(
    () => activeMemberSubscriptions(account.data?.subscriptions ?? [], memberPlanIds, Date.now() / 1000),
    [account.data?.subscriptions, memberPlanIds]
  )
  return { account, catalog, memberPlans, memberPlanIds, current, active: memberGroup && current.length > 0 }
}
