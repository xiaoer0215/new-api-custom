/*
Copyright (C) 2023-2026 QuantumNous
*/
import type { PlanRecord, UserSubscriptionRecord } from '../types'

export function isProGroup(group?: string) {
  return /^(svip|pro)$/i.test(group?.trim() ?? '')
}

export function isMemberPlan({ plan }: PlanRecord) {
  return plan?.show_in_member_upgrade === true && isProGroup(plan.upgrade_group)
}

export function activeMemberSubscriptions(
  subscriptions: UserSubscriptionRecord[],
  memberPlanIds: Set<number>,
  now: number
) {
  return subscriptions.filter(({ subscription }) =>
    memberPlanIds.has(subscription?.plan_id) &&
    subscription.status === 'active' &&
    subscription.start_time <= now &&
    subscription.end_time > now
  )
}
