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
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Check,
  Crown,
  Gift,
  Info,
  MessageCircle,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { HtmlContent } from '@/components/html-content'
import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  getPublicPlans,
  getSelfSubscriptionFull,
} from '@/features/subscriptions/api'
import { SubscriptionPurchaseDialog } from '@/features/subscriptions/components/dialogs/subscription-purchase-dialog'
import { formatDuration, formatTimestamp } from '@/features/subscriptions/lib'
import type {
  PlanRecord,
  UserSubscriptionRecord,
} from '@/features/subscriptions/types'
import { useTopupInfo } from '@/features/wallet/hooks'
import type { PaymentMethod } from '@/features/wallet/types'
import { useStatus } from '@/hooks/use-status'
import { api } from '@/lib/api'
import { getUserAvatarFallback, getUserAvatarUrl } from '@/lib/avatar'
import { ROLE } from '@/lib/roles'
import { parseSiteFlag } from '@/lib/site-flag'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

type FaqItem = {
  question: string
  answer: string
}

type BenefitItem = {
  title: string
  description: string
}

function parseFaq(value: unknown, fallback: FaqItem[]): FaqItem[] {
  if (!value) return fallback
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value
    if (!Array.isArray(parsed)) return fallback
    const items = parsed
      .map((item) => ({
        question: String(item?.question || '').trim(),
        answer: String(item?.answer || '').trim(),
      }))
      .filter((item) => item.question && item.answer)
    return items.length > 0 ? items : fallback
  } catch {
    return fallback
  }
}

function getEpayMethods(payMethods: PaymentMethod[] = []): PaymentMethod[] {
  return payMethods.filter(
    (method) =>
      method?.type && method.type !== 'stripe' && method.type !== 'creem'
  )
}

function pickLatestSubscription(subscriptions: UserSubscriptionRecord[]) {
  return subscriptions.reduce<UserSubscriptionRecord | null>((latest, item) => {
    if (!latest) return item
    const latestEnd = Number(latest.subscription?.end_time || 0)
    const currentEnd = Number(item.subscription?.end_time || 0)
    return currentEnd > latestEnd ? item : latest
  }, null)
}

function getPlanRecordPlan(record: PlanRecord) {
  return record?.plan
}

function getPrimaryName(
  user?: { display_name?: string; username?: string } | null
) {
  return user?.display_name || user?.username || 'PRO'
}

function normalizeProText(value: unknown) {
  return String(value ?? '').replaceAll(/\bSVIP\b/gi, 'PRO')
}

function parseBenefits(value: unknown, fallback: BenefitItem[]): BenefitItem[] {
  if (!value) return fallback
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value
    if (!Array.isArray(parsed)) return fallback
    const items = parsed
      .map((item) => ({
        title: String(item?.title || '').trim(),
        description: String(item?.description || '').trim(),
      }))
      .filter((item) => item.title && item.description)
    return items.length > 0 ? items : fallback
  } catch {
    return fallback
  }
}

function isInlineSvgMarkup(value: unknown) {
  const trimmed = String(value || '').trim()
  return (
    trimmed.startsWith('<svg') ||
    (trimmed.startsWith('<?xml') && trimmed.includes('<svg'))
  )
}

function sanitizeInlineSvgMarkup(value: unknown) {
  return String(value || '')
    .replaceAll(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replaceAll(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replaceAll(/\son[a-z-]+\s*=\s*(['"]).*?\1/gi, '')
    .replaceAll(
      /\s(?:href|xlink:href)\s*=\s*(['"])\s*javascript:[\s\S]*?\1/gi,
      ''
    )
}

function GroupIconPreview({
  value,
  fallback,
  className,
}: {
  value?: string
  fallback: string
  className?: string
}) {
  const trimmed = String(value || '').trim()
  if (!trimmed) {
    return (
      <div
        className={cn(
          'grid h-24 w-full place-items-center rounded-[8px] bg-muted text-lg font-bold text-muted-foreground',
          className
        )}
      >
        {fallback}
      </div>
    )
  }
  const src = isInlineSvgMarkup(trimmed)
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sanitizeInlineSvgMarkup(trimmed))}`
    : trimmed
  return (
    <div className={cn('grid h-28 w-full place-items-center', className)}>
      <img
        src={src}
        alt={fallback}
        className='block max-h-full max-w-full object-contain'
        referrerPolicy='no-referrer'
      />
    </div>
  )
}

function getMemberUpgradeContentLocale(language?: string) {
  const normalized = String(language || '')
    .replaceAll('_', '-')
    .toLowerCase()
  if (
    normalized === 'zhtw' ||
    normalized === 'zh-tw' ||
    normalized === 'zh-hk' ||
    normalized === 'zh-mo' ||
    normalized.startsWith('zh-hant')
  ) {
    return 'zhTW' as const
  }
  if (
    normalized === 'zh' ||
    normalized === 'zhcn' ||
    normalized === 'zh-cn' ||
    normalized === 'zh-hans' ||
    normalized.startsWith('zh-hans')
  ) {
    return 'zh' as const
  }
  return 'en' as const
}

function getPlanDurationSeconds(plan: Partial<PlanRecord['plan']>) {
  const unit = String(plan?.duration_unit || 'month').toLowerCase()
  const value = Number(plan?.duration_value || 1)
  if (unit === 'year') return value * 365 * 24 * 3600
  if (unit === 'month') return value * 30 * 24 * 3600
  if (unit === 'day') return value * 24 * 3600
  if (unit === 'hour') return value * 3600
  if (unit === 'custom') return Number(plan?.custom_seconds || 0)
  return value
}

function detectPlanCategory(plan: Partial<PlanRecord['plan']>) {
  const unit = String(plan?.duration_unit || 'month').toLowerCase()
  const value = Number(plan?.duration_value || 1)
  const seconds = getPlanDurationSeconds(plan)
  const title = String(plan?.title || plan?.subtitle || '').toLowerCase()
  if (unit === 'year' || value === 12 || title.includes('year')) return 'year'
  if (unit === 'day' && value >= 360) return 'year'
  if (seconds >= 360 * 24 * 3600) return 'year'
  if (unit === 'month' && value === 6) return 'half_year'
  if (unit === 'month' && value === 3) return 'quarter'
  if (unit === 'day' && value >= 88 && value <= 95) return 'quarter'
  if (seconds >= 88 * 24 * 3600 && seconds <= 95 * 24 * 3600) return 'quarter'
  if (unit === 'month' && value === 1) return 'month'
  if (unit === 'day' && value >= 28 && value <= 31) return 'month'
  if (seconds >= 28 * 24 * 3600 && seconds <= 31 * 24 * 3600) return 'month'
  if (unit === 'day' && value === 7) return 'week'
  if (unit === 'day' && value === 1) return 'day'
  if (seconds > 0 && seconds < 7 * 24 * 3600) return 'short_term'
  return 'custom'
}

function getPlanCategorySortRank(plan: Partial<PlanRecord['plan']>) {
  const category = detectPlanCategory(plan)
  if (category === 'month') return 10
  if (category === 'quarter') return 20
  if (category === 'year') return 30
  if (category === 'half_year') return 40
  if (category === 'week') return 50
  if (category === 'day') return 60
  if (category === 'short_term') return 70
  return 80
}

function getConfiguredText(
  source: Record<string, unknown> | null | undefined,
  keys: string[],
  fallback: string
) {
  for (const key of keys) {
    const text = normalizeProText(source?.[key]).trim()
    if (text) return text
  }
  return fallback
}

export function MemberUpgrade() {
  const { t, i18n } = useTranslation()
  const { status, loading: statusLoading } = useStatus()
  const { topupInfo } = useTopupInfo()
  const auth = useAuthStore((state) => state.auth)
  const authUser = auth.user

  useEffect(() => {
    if (!auth.user || !auth.accessToken) {
      window.location.replace('/sign-in')
      return
    }
    let active = true
    void api
      .get('/api/user/self', {
        skipErrorHandler: true,
        skipAuthRefresh: true,
        disableDuplicate: true,
      })
      .catch((error) => {
        if (!active) return
        if (
          error?.response?.status === 401 ||
          error?.response?.status === 403
        ) {
          window.location.replace(
            '/sign-in?expired=true&redirect=%2Fconsole%2Fmember_upgrade'
          )
        }
      })
    return () => {
      active = false
    }
  }, [auth.accessToken, auth.user])

  const [plans, setPlans] = useState<PlanRecord[]>([])
  const [activeSubscriptions, setActiveSubscriptions] = useState<
    UserSubscriptionRecord[]
  >([])
  const [allSubscriptions, setAllSubscriptions] = useState<
    UserSubscriptionRecord[]
  >([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [purchaseOpen, setPurchaseOpen] = useState(false)
  const [selectedPlan, setSelectedPlan] = useState<PlanRecord | null>(null)

  const enabled = parseSiteFlag(status?.MemberUpgradeEnabled, true)
  const adminOnly = parseSiteFlag(status?.MemberUpgradeAdminOnly, false)
  const isAdmin = (authUser?.role || 0) >= ROLE.ADMIN

  const contentLocale = getMemberUpgradeContentLocale(
    i18n.resolvedLanguage || i18n.language
  )

  const localizeBackendText = useCallback((value: unknown, fallback = '') => {
    const text = normalizeProText(value).trim()
    if (!text) return fallback
    return text || fallback
  }, [])

  const faqItems = useMemo(() => {
    const fallback = [
      {
        question: 'Can a PRO purchase be refunded?',
        answer:
          'Subscription purchases are non-refundable after activation. Please review the plan details before confirming payment.',
      },
      {
        question: 'What happens when my PRO plan expires?',
        answer:
          'Your account returns to the standard user state. Historical data and account settings remain unchanged.',
      },
    ]
    if (contentLocale !== 'en') {
      fallback[0] = {
        question: t('Can a PRO purchase be refunded?'),
        answer: t(
          'Subscription purchases are non-refundable after activation. Please review the plan details before confirming payment.'
        ),
      }
      fallback[1] = {
        question: t('What happens when my PRO plan expires?'),
        answer: t(
          'Your account returns to the standard user state. Historical data and account settings remain unchanged.'
        ),
      }
    }
    const statusFields = status as Record<string, unknown> | undefined
    let source = getConfiguredText(statusFields, ['MemberUpgradeFAQEn'], '')
    if (contentLocale === 'zh') {
      source = getConfiguredText(
        statusFields,
        ['MemberUpgradeFAQZh', 'MemberUpgradeFAQ'],
        ''
      )
    } else if (contentLocale === 'zhTW') {
      source = getConfiguredText(statusFields, ['MemberUpgradeFAQZhTW'], '')
    }
    return parseFaq(source, fallback).map((item) => ({
      question: localizeBackendText(
        item.question,
        'PRO plans and benefits are subject to the current page description.'
      ),
      answer: localizeBackendText(
        item.answer,
        'PRO plans and benefits are subject to the current page description.'
      ),
    }))
  }, [contentLocale, localizeBackendText, status, t])

  const statusFields = status as Record<string, unknown> | undefined
  const fallbackBalanceTitle = t('Balance conversion note')
  const fallbackBalanceContent = t(
    'After upgrading to PRO, balance display may be adjusted according to plan rules. Future top-ups and usage will be calculated with the PRO rate. Display changes do not affect saved data; please refer to plan details and billing records.'
  )
  let balanceFields = {
    title: getConfiguredText(
      statusFields,
      ['MemberBalanceConversionTitleEn'],
      fallbackBalanceTitle
    ),
    content: getConfiguredText(
      statusFields,
      ['MemberBalanceConversionContentEn'],
      fallbackBalanceContent
    ),
  }
  if (contentLocale === 'zh') {
    balanceFields = {
      title: getConfiguredText(
        statusFields,
        ['MemberBalanceConversionTitleZh', 'MemberBalanceConversionTitle'],
        fallbackBalanceTitle
      ),
      content: getConfiguredText(
        statusFields,
        ['MemberBalanceConversionContentZh', 'MemberBalanceConversionContent'],
        fallbackBalanceContent
      ),
    }
  } else if (contentLocale === 'zhTW') {
    balanceFields = {
      title: getConfiguredText(
        statusFields,
        ['MemberBalanceConversionTitleZhTW'],
        fallbackBalanceTitle
      ),
      content: getConfiguredText(
        statusFields,
        ['MemberBalanceConversionContentZhTW'],
        fallbackBalanceContent
      ),
    }
  }
  const rawBalanceContent = normalizeProText(balanceFields.content).trim()
  const balanceTitle = normalizeProText(balanceFields.title).trim()
  const balanceConversionEnabled = parseSiteFlag(
    status?.MemberBalanceConversionEnabled,
    true
  )

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [planRes, selfRes] = await Promise.all([
        getPublicPlans(),
        getSelfSubscriptionFull(),
      ])
      if (planRes.success) setPlans(planRes.data || [])
      if (selfRes.success && selfRes.data) {
        setActiveSubscriptions(selfRes.data.subscriptions || [])
        setAllSubscriptions(selfRes.data.all_subscriptions || [])
      }
    } finally {
      setLoading(false)
    }
  }, [])

  const refreshSubscriptions = useCallback(async () => {
    setRefreshing(true)
    try {
      const res = await getSelfSubscriptionFull()
      if (res.success && res.data) {
        setActiveSubscriptions(res.data.subscriptions || [])
        setAllSubscriptions(res.data.all_subscriptions || [])
      }
    } finally {
      setRefreshing(false)
    }
  }, [])

  const handlePurchaseSuccess = useCallback(async () => {
    await refreshSubscriptions()
    try {
      const res = await api.get('/api/user/self', {
        skipErrorHandler: true,
        skipAuthRefresh: true,
        disableDuplicate: true,
      })
      if (res.data?.data) auth.setUser(res.data.data)
    } catch {
      // Subscription data is already refreshed; the auth refresh is best effort.
    }
  }, [auth, refreshSubscriptions])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const memberPlans = useMemo(() => {
    const enabledPlans = plans.filter(
      (item) => getPlanRecordPlan(item)?.enabled
    )
    return enabledPlans
      .filter((item) => {
        const plan = getPlanRecordPlan(item)
        const group = String(plan?.upgrade_group || '')
          .trim()
          .toLowerCase()
        return (
          plan?.show_in_member_upgrade === true &&
          (group === 'svip' || group === 'pro')
        )
      })
      .sort((a, b) => {
        const ap = getPlanRecordPlan(a)
        const bp = getPlanRecordPlan(b)
        return (
          Number(ap?.sort_order || 0) - Number(bp?.sort_order || 0) ||
          Number(ap?.price_amount || 0) - Number(bp?.price_amount || 0) ||
          Number(ap?.id || 0) - Number(bp?.id || 0)
        )
      })
  }, [plans])

  const memberPlanIdSet = useMemo(
    () =>
      new Set(
        memberPlans.map((item) => getPlanRecordPlan(item)?.id).filter(Boolean)
      ),
    [memberPlans]
  )

  const activeMemberSubscriptions = useMemo(
    () =>
      activeSubscriptions.filter((item) =>
        memberPlanIdSet.has(item.subscription?.plan_id)
      ),
    [activeSubscriptions, memberPlanIdSet]
  )

  const allMemberSubscriptions = useMemo(
    () =>
      allSubscriptions.filter((item) =>
        memberPlanIdSet.has(item.subscription?.plan_id)
      ),
    [allSubscriptions, memberPlanIdSet]
  )

  const currentGroup = String(authUser?.group || 'default')
    .trim()
    .toLowerCase()
  const isProGroup = currentGroup === 'svip' || currentGroup === 'pro'
  const hasActiveMemberSubscription = activeMemberSubscriptions.length > 0
  const latestActiveSubscription = useMemo(
    () => pickLatestSubscription(activeMemberSubscriptions),
    [activeMemberSubscriptions]
  )
  const latestMemberSubscription = useMemo(
    () => pickLatestSubscription(allMemberSubscriptions),
    [allMemberSubscriptions]
  )
  const activeMemberEndTime = Number(
    latestActiveSubscription?.subscription?.end_time || 0
  )
  const latestMemberEndTime = Number(
    latestMemberSubscription?.subscription?.end_time || 0
  )
  const active = isProGroup && hasActiveMemberSubscription

  const displayPlans = useMemo(
    () =>
      [...memberPlans].sort((a, b) => {
        const ap = getPlanRecordPlan(a)
        const bp = getPlanRecordPlan(b)
        return (
          getPlanCategorySortRank(ap) - getPlanCategorySortRank(bp) ||
          getPlanDurationSeconds(ap) - getPlanDurationSeconds(bp) ||
          Number(ap?.price_amount || 0) - Number(bp?.price_amount || 0) ||
          Number(ap?.id || 0) - Number(bp?.id || 0)
        )
      }),
    [memberPlans]
  )

  const purchaseCountMap = useMemo(() => {
    const map = new Map<number, number>()
    for (const item of allMemberSubscriptions) {
      const planId = item.subscription?.plan_id
      if (planId) map.set(planId, (map.get(planId) || 0) + 1)
    }
    return map
  }, [allMemberSubscriptions])

  const getPlanDisplayMeta = useCallback(
    (plan: Partial<PlanRecord['plan']>) => {
      const category = detectPlanCategory(plan)
      const meta = {
        month: {
          title: t('Monthly plan'),
          badge: t('Starter plan'),
          actionLabel: t('Choose monthly plan'),
          bullets: [
            t('Lightweight access for first-time use.'),
            t('PRO identity and benefits activate after purchase.'),
            t('Validity is clearly visible and easy to track.'),
            t('Ideal for testing before committing long term.'),
          ],
        },
        quarter: {
          title: t('Quarterly plan'),
          badge: t('Recommended plan'),
          actionLabel: t('Choose quarterly plan'),
          bullets: [
            t('Balanced cycle for regular use.'),
            t('Three months of continuous validity reduces repeat operations.'),
            t('Membership status and expiry are shown together.'),
            t('Best for stable use without annual commitment.'),
          ],
        },
        half_year: {
          title: t('Half-year plan'),
          badge: t('Stable plan'),
          actionLabel: t('Choose half-year plan'),
          bullets: [
            t('Designed for medium-term stable use.'),
            t('Reduces renewal interruptions.'),
            t('Identity display and expiry stay synchronized.'),
            t('More convenient than short-term plans.'),
          ],
        },
        year: {
          title: t('Annual plan'),
          badge: t('Long-term plan'),
          actionLabel: t('Choose annual plan'),
          bullets: [
            t('Long-term PRO plan for continuous use.'),
            t('Valid for the full year without repeated renewals.'),
            t('Identity display and benefit status remain active long term.'),
            t('Ideal for users who value stability and continuity.'),
          ],
        },
        week: {
          title: t('Weekly plan'),
          badge: t('Flexible plan'),
          actionLabel: t('Choose weekly plan'),
          bullets: [
            t('A flexible short-cycle option.'),
            t('Validity is still synchronized after activation.'),
            t('The account returns to standard display after expiry.'),
            t('Useful for on-demand access.'),
          ],
        },
        day: {
          title: t('Daily plan'),
          badge: t('Flexible plan'),
          actionLabel: t('Choose daily plan'),
          bullets: [
            t('Suitable for temporary access or quick trials.'),
            t('Validity is synchronized after activation.'),
            t('The account returns to standard display after expiry.'),
            t('Flexible for occasional use.'),
          ],
        },
        short_term: {
          title: t('Short-term plan'),
          badge: t('Short-term plan'),
          actionLabel: t('Choose plan'),
          bullets: [
            t(
              'Current duration is {{duration}}, suitable for flexible scenarios.',
              {
                duration: formatDuration(plan, t),
              }
            ),
            t('Validity is synchronized after activation.'),
            t('The account returns to standard display after expiry.'),
            t('Flexible for occasional use.'),
          ],
        },
        custom: {
          title: t('Custom plan'),
          badge: t('Custom plan'),
          actionLabel: t('Choose plan'),
          bullets: [
            t(
              'Current duration is {{duration}}, suitable for flexible scenarios.',
              {
                duration: formatDuration(plan, t),
              }
            ),
            t('Validity is synchronized after activation.'),
            t('The account returns to standard display after expiry.'),
            t('Flexible for occasional use.'),
          ],
        },
      } as const
      return meta[category as keyof typeof meta] || meta.custom
    },
    [t]
  )

  const planTitleMap = useMemo(() => {
    const map = new Map<number, string>()
    for (const item of memberPlans) {
      const plan = getPlanRecordPlan(item)
      if (plan?.id) map.set(plan.id, getPlanDisplayMeta(plan).title)
    }
    return map
  }, [getPlanDisplayMeta, memberPlans])

  const latestSubscription = active
    ? latestActiveSubscription
    : latestMemberSubscription

  const currentPlanName =
    active && latestSubscription?.subscription?.plan_id
      ? normalizeProText(
          planTitleMap.get(latestSubscription.subscription.plan_id) ||
            t('Current plan')
        )
      : t('No active plan')
  let validUntil = '-'
  if (activeMemberEndTime > 0) {
    validUntil = formatTimestamp(activeMemberEndTime)
  } else if (latestMemberEndTime > 0) {
    validUntil = formatTimestamp(latestMemberEndTime)
  }
  const displayName = getPrimaryName(authUser)
  const avatarUrl = getUserAvatarUrl(authUser?.id)
  const avatarFallback = getUserAvatarFallback(displayName)
  let statusDescription = t(
    'Activate PRO to display PRO identity and enjoy preferential rates.'
  )
  if (active) {
    statusDescription = t(
      'Your PRO benefits are active with preferential rates.'
    )
  } else if (latestMemberEndTime > 0) {
    statusDescription = t(
      'Your PRO benefits have expired. Renew to keep PRO display and preferential rates.'
    )
  }
  let statusTone = 'bg-muted/30 text-muted-foreground'
  if (active) {
    statusTone = 'bg-success/10 text-success'
  } else if (latestMemberEndTime > 0) {
    statusTone = 'bg-destructive/10 text-destructive'
  }
  const primaryActionLabel = active
    ? t('View current benefits')
    : t('Subscribe Now')
  const selectedPlanDisplayName = selectedPlan
    ? getPlanDisplayMeta(getPlanRecordPlan(selectedPlan)).title
    : undefined
  const heroHighlights = useMemo(
    () => [
      t('PRO identity display'),
      t('Preferential usage rates'),
      t('Clear validity period'),
    ],
    [t]
  )
  const defaultBenefits = useMemo(() => {
    const benefitText = (value: string) =>
      contentLocale === 'en' ? value : t(value)
    return [
      {
        title: benefitText('PRO identity display'),
        desc: benefitText(
          'Show a premium PRO badge on personal and related pages.'
        ),
        icon: Crown,
      },
      {
        title: benefitText('Preferential usage rates'),
        desc: benefitText(
          'Use lower base pricing configured for PRO plans after upgrade.'
        ),
        icon: TrendingDown,
      },
      {
        title: benefitText('Daily check-in rewards'),
        desc: benefitText('Daily check-ins can provide extra quota rewards.'),
        icon: Gift,
      },
      {
        title: benefitText('Priority experience'),
        desc: benefitText(
          'PRO users can access selected new capabilities earlier.'
        ),
        icon: Sparkles,
      },
      {
        title: benefitText('Membership data panel'),
        desc: benefitText(
          'View membership status, usage statistics, and analytics.'
        ),
        icon: CalendarClock,
      },
      {
        title: benefitText('Priority technical support'),
        desc: benefitText(
          'PRO users receive faster issue response and support.'
        ),
        icon: MessageCircle,
      },
    ]
  }, [contentLocale, t])
  const featureCards = useMemo(() => {
    const statusFields = status as Record<string, unknown> | undefined
    let source = getConfiguredText(
      statusFields,
      ['MemberUpgradeBenefitsEn'],
      ''
    )
    if (contentLocale === 'zh') {
      source = getConfiguredText(statusFields, ['MemberUpgradeBenefitsZh'], '')
    } else if (contentLocale === 'zhTW') {
      source = getConfiguredText(
        statusFields,
        ['MemberUpgradeBenefitsZhTW'],
        ''
      )
    }
    const configured = parseBenefits(source, []).map((item, index) => ({
      title: item.title,
      desc: item.description,
      icon: defaultBenefits[index % defaultBenefits.length].icon,
    }))
    return configured.length > 0 ? configured : defaultBenefits
  }, [contentLocale, defaultBenefits, status])

  if (!enabled && !statusLoading) {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Upgrade to PRO')}</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <Card data-card-hover='false'>
            <CardContent className='text-muted-foreground py-10 text-center text-sm'>
              {t('PRO upgrade is disabled')}
            </CardContent>
          </Card>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  if (adminOnly && !isAdmin && !statusLoading) {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Upgrade to PRO')}</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <Card data-card-hover='false'>
            <CardContent className='text-muted-foreground py-10 text-center text-sm'>
              {t('PRO upgrade is available to administrators only')}
            </CardContent>
          </Card>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  if (loading || statusLoading) {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Upgrade to PRO')}</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <div className='grid w-full gap-4'>
            <Skeleton className='h-52 w-full rounded-[8px]' />
            <div className='grid gap-4 lg:grid-cols-3'>
              <Skeleton className='h-56 rounded-[8px]' />
              <Skeleton className='h-56 rounded-[8px]' />
              <Skeleton className='h-56 rounded-[8px]' />
            </div>
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  return (
    <>
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Upgrade to PRO')}</SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          {isAdmin ? (
            <Button
              variant='outline'
              size='sm'
              onClick={() => {
                window.location.href =
                  '/system-settings/operations/member-upgrade'
              }}
            >
              <Settings className='h-4 w-4' />
              {t('PRO Settings')}
            </Button>
          ) : null}
          <Button
            variant='outline'
            size='sm'
            onClick={refreshSubscriptions}
            disabled={refreshing}
          >
            <RefreshCw
              className={cn('h-4 w-4', refreshing && 'animate-spin')}
            />
            {t('Refresh')}
          </Button>
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <div className='relative min-h-full pb-5'>
            <div className='relative z-10 flex w-full min-w-0 flex-col gap-5 sm:gap-6 [&_h2]:text-[17px] [&_h2]:leading-6'>
              <section className='border-primary/15 from-card via-card to-primary/8 overflow-hidden rounded-lg border bg-linear-to-br'>
                <div className='flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between'>
                  <div className='flex min-w-0 items-center gap-3 sm:gap-4'>
                    <div className='border-border relative h-12 w-12 shrink-0 rounded-full border p-0.5 sm:h-14 sm:w-14'>
                      <Avatar className='ring-background h-full w-full rounded-full ring-1'>
                        {avatarUrl && <AvatarImage alt='' src={avatarUrl} />}
                        <AvatarFallback className='font-semibold'>
                          {avatarFallback}
                        </AvatarFallback>
                      </Avatar>
                      {active ? (
                        <span className='border-background bg-success text-success-foreground absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full border-2'>
                          <Crown className='size-3' />
                        </span>
                      ) : null}
                    </div>
                    <div className='min-w-0'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <span className='truncate text-lg font-semibold tracking-tight sm:text-xl'>
                          {displayName}
                        </span>
                        <Badge
                          variant={active ? 'default' : 'secondary'}
                          className='rounded-md px-2 py-0.5 text-xs'
                        >
                          {active ? <Crown className='h-3 w-3' /> : null}
                          {active ? t('PRO Member') : t('Standard User')}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <div className='flex w-full shrink-0 flex-row gap-2 sm:w-auto'>
                    {!active ? (
                      <Button
                        className='h-9 flex-1 rounded-md px-4 sm:flex-none'
                        onClick={() =>
                          document.querySelector('#pricing')?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'start',
                          })
                        }
                      >
                        {t('Subscribe Now')}
                      </Button>
                    ) : null}
                    <Button
                      variant='outline'
                      className='h-9 flex-1 rounded-md px-4 sm:flex-none'
                      onClick={() =>
                        document.querySelector('#faq')?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        })
                      }
                    >
                      {t('View details')}
                    </Button>
                  </div>
                </div>

                <dl className='grid grid-cols-1 border-t sm:grid-cols-3'>
                  {[
                    {
                      label: t('Current plan'),
                      value: currentPlanName,
                      icon: BadgeCheck,
                    },
                    {
                      label: t('Valid until'),
                      value:
                        active || latestMemberEndTime > 0 ? validUntil : '—',
                      icon: CalendarClock,
                    },
                    {
                      label: t('Current rate'),
                      value: active
                        ? t('PRO preferential rate')
                        : t('Standard rate'),
                      icon: TrendingDown,
                    },
                  ].map((item, index) => (
                    <div
                      key={item.label}
                      className={cn(
                        'flex min-w-0 items-start gap-2.5 px-4 py-3 sm:px-5',
                        index > 0 && 'border-t sm:border-t-0 sm:border-l'
                      )}
                    >
                      <item.icon className='text-muted-foreground mt-0.5 size-4 shrink-0' />
                      <div className='min-w-0'>
                        <dt className='text-muted-foreground text-xs'>
                          {item.label}
                        </dt>
                        <dd className='mt-0.5 truncate text-sm font-medium'>
                          {item.value}
                        </dd>
                      </div>
                    </div>
                  ))}
                </dl>

                <div
                  className={cn(
                    'flex items-start gap-2.5 border-t px-4 py-3 text-sm leading-6 sm:px-5',
                    statusTone
                  )}
                >
                  {active ? (
                    <ShieldCheck className='mt-0.5 size-4 shrink-0' />
                  ) : (
                    <Info className='mt-0.5 size-4 shrink-0' />
                  )}
                  <span>{statusDescription}</span>
                </div>
              </section>

              {balanceConversionEnabled &&
              !active &&
              balanceTitle &&
              rawBalanceContent ? (
                <section className='flex w-full items-start gap-3 rounded-md border border-(--status-caution)/25 bg-(--status-caution)/5 p-4'>
                  <div className='text-warning grid size-9 shrink-0 place-items-center rounded-md bg-(--status-caution)/10'>
                    <Gift className='size-4' />
                  </div>
                  <div>
                    <h3 className='text-warning text-sm font-semibold'>
                      {balanceTitle}
                    </h3>
                    <HtmlContent
                      className='text-muted-foreground mt-1 text-sm leading-6 whitespace-pre-wrap'
                      content={rawBalanceContent}
                    />
                  </div>
                </section>
              ) : null}

              {active ? (
                <section
                  id='pricing'
                  className='border-success/25 bg-success/5 flex scroll-mt-24 items-start gap-3 rounded-md border p-4'
                >
                  <ShieldCheck className='text-success mt-0.5 size-4 shrink-0' />
                  <div>
                    <h3 className='text-sm font-semibold'>
                      {t('PRO is already active')}
                    </h3>
                    <p className='text-muted-foreground mt-1 text-sm leading-6'>
                      {t(
                        'Your current PRO benefits are active. Renewal is available after the plan expires.'
                      )}
                    </p>
                  </div>
                </section>
              ) : null}

              <section>
                <div className='mb-4 border-b pb-3'>
                  <h2 className='text-xl font-semibold tracking-tight sm:text-2xl'>
                    {t('PRO benefits')}
                  </h2>
                  <p className='text-muted-foreground mt-1 text-sm'>
                    {active
                      ? t(
                          'Your PRO benefits are active with preferential rates.'
                        )
                      : t(
                          'Activate PRO to display PRO identity and enjoy preferential rates.'
                        )}
                  </p>
                </div>
                <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
                  {featureCards.map((item) => (
                    <div
                      key={item.title}
                      className='border-border bg-card hover:border-foreground/20 rounded-md border p-4 transition-colors'
                    >
                      <div className='bg-muted text-muted-foreground mb-3 grid size-9 place-items-center rounded-md'>
                        <item.icon className='size-4' />
                      </div>
                      <h3 className='font-medium'>{item.title}</h3>
                      <p className='text-muted-foreground mt-1.5 text-sm leading-6'>
                        {item.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {!active ? (
                <section id='pricing' className='scroll-mt-24 pt-2'>
                  <div className='mb-5 border-b pb-4 sm:flex sm:items-end sm:justify-between sm:gap-6'>
                    <h2 className='text-xl font-semibold tracking-tight sm:text-2xl'>
                      {active ? t('Subscribe Now') : t('Choose your PRO plan')}
                    </h2>
                    <p className='text-muted-foreground mt-1 text-xs leading-5 sm:mt-0 sm:max-w-xl sm:text-right'>
                      {t(
                        'Monthly plans are ideal for first-time upgrades, quarterly plans suit steady use, and annual plans keep PRO active for the long term.'
                      )}
                    </p>
                  </div>
                  {displayPlans.length > 0 ? (
                    <div
                      className={cn(
                        'grid items-stretch gap-3',
                        displayPlans.length === 1 && 'w-full max-w-sm',
                        displayPlans.length === 2 && 'sm:grid-cols-2',
                        displayPlans.length >= 3 &&
                          'sm:grid-cols-2 xl:grid-cols-3'
                      )}
                    >
                      {displayPlans.map((item, index) => {
                        const plan = item.plan
                        const planMeta = getPlanDisplayMeta(plan)
                        const planTitle = planMeta.title
                        const price = Number(plan.price_amount || 0).toFixed(2)
                        const limit = Number(plan.max_purchase_per_user || 0)
                        const count = purchaseCountMap.get(plan.id) || 0
                        const reached = limit > 0 && count >= limit
                        const featured =
                          displayPlans.length === 1 ||
                          index === Math.floor(displayPlans.length / 2)

                        return (
                          <div
                            key={plan.id}
                            className={cn(
                              'relative flex min-w-0 flex-col rounded-md border bg-card p-4 sm:p-5',
                              featured
                                ? 'border-primary/50 shadow-sm'
                                : 'border-border transition-colors hover:border-foreground/20'
                            )}
                          >
                            <div className='flex h-full flex-col'>
                              <div className='mb-3 flex min-h-5 items-center justify-end gap-2'>
                                {featured ? (
                                  <Badge className='rounded-md px-2 py-0.5 text-xs'>
                                    <Sparkles className='size-3' />
                                    {t('Recommended')}
                                  </Badge>
                                ) : null}
                              </div>
                              <h3 className='text-lg font-semibold'>
                                {planTitle}
                              </h3>
                              <div className='mt-2 mb-4 flex items-baseline gap-2'>
                                <span className='text-3xl font-semibold tracking-tight tabular-nums'>
                                  ${price}
                                </span>
                                <span className='text-muted-foreground text-sm'>
                                  / {formatDuration(plan, t)}
                                </span>
                              </div>
                              <ul className='text-muted-foreground mb-5 flex-1 space-y-2.5 border-t pt-4 text-sm leading-6'>
                                {planMeta.bullets.map((label) => (
                                  <li
                                    key={label}
                                    className='flex items-start gap-3'
                                  >
                                    <span
                                      className={cn(
                                        'mt-2 size-1.5 shrink-0 rounded-full',
                                        featured
                                          ? 'bg-primary'
                                          : 'bg-muted-foreground/50'
                                      )}
                                    />
                                    <span>{label}</span>
                                  </li>
                                ))}
                                {limit > 0 ? (
                                  <li className='flex items-start gap-3'>
                                    <span className='bg-muted-foreground/50 mt-2 size-1.5 shrink-0 rounded-full' />
                                    <span>
                                      {t(
                                        'Purchase limit: {{count}}/{{limit}}',
                                        {
                                          count,
                                          limit,
                                        }
                                      )}
                                    </span>
                                  </li>
                                ) : null}
                              </ul>
                              <Button
                                disabled={reached}
                                variant={featured ? 'default' : 'outline'}
                                className='h-9 w-full rounded-md'
                                onClick={() => {
                                  setSelectedPlan(item)
                                  setPurchaseOpen(true)
                                }}
                              >
                                {reached
                                  ? t('Limit Reached')
                                  : planMeta.actionLabel}
                              </Button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div className='border-border bg-card rounded-md border p-6 text-center'>
                      <ShieldCheck className='text-muted-foreground mx-auto size-8' />
                      <h3 className='mt-2 font-medium'>
                        {active
                          ? t('PRO is already active')
                          : t('No PRO plans available')}
                      </h3>
                    </div>
                  )}
                </section>
              ) : null}

              <section id='faq' className='scroll-mt-24 border-t pt-6'>
                <div className='mb-4 border-b pb-3'>
                  <h2 className='text-xl font-semibold tracking-tight sm:text-2xl'>
                    {t('Frequently asked questions')}
                  </h2>
                  <p className='text-muted-foreground mt-1 text-sm'>
                    {t('Review the most common details before upgrading.')}
                  </p>
                </div>
                <div className='grid gap-3 md:grid-cols-2'>
                  {faqItems.map((item) => (
                    <div
                      key={`${item.question}-${item.answer}`}
                      className='border-border bg-card rounded-md border p-4'
                    >
                      <h3 className='flex items-start gap-2.5 text-sm font-semibold'>
                        <MessageCircle className='text-muted-foreground mt-0.5 size-4 shrink-0' />
                        {item.question}
                      </h3>
                      <p className='text-muted-foreground mt-2 pl-[26px] text-sm leading-6'>
                        {item.answer}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>

          <div className='hidden'>
            <section className='border-border/70 bg-card relative overflow-hidden rounded-[32px] border shadow-[0_18px_60px_rgba(15,23,42,0.08)]'>
              <div className='pointer-events-none absolute inset-0 overflow-hidden'>
                <div className='absolute -top-24 right-[-4rem] h-72 w-72 rounded-full bg-sky-500/10 blur-3xl' />
                <div className='absolute -bottom-24 left-[-5rem] h-72 w-72 rounded-full bg-violet-500/10 blur-3xl' />
              </div>
              <div className='via-background relative grid gap-6 bg-gradient-to-br from-sky-500/10 to-violet-500/10 p-6 sm:p-8 lg:grid-cols-[minmax(0,1.08fr)_380px] lg:items-start'>
                <div className='space-y-6'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <Badge
                      variant={active ? 'default' : 'secondary'}
                      className='rounded-[5px] px-3 py-1.5'
                    >
                      <Crown className='h-3.5 w-3.5' />
                      {active ? t('PRO Member') : t('Standard User')}
                    </Badge>
                    <Badge
                      variant='outline'
                      className='rounded-[5px] px-3 py-1.5'
                    >
                      {active ? t('PRO preferential rate') : t('Standard rate')}
                    </Badge>
                  </div>

                  <div className='space-y-3'>
                    <h1 className='max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl'>
                      {t('Upgrade to PRO')}
                    </h1>
                    <p className='text-muted-foreground max-w-3xl text-sm leading-7 sm:text-base'>
                      {t(
                        'After activation, your page identity switches to PRO and the validity period is shown clearly. PRO base rates are lower for long-term display and better usage costs.'
                      )}
                    </p>
                  </div>

                  <div className='flex flex-wrap gap-2'>
                    {heroHighlights.map((item) => (
                      <span
                        key={item}
                        className='border-border/60 bg-background/80 text-foreground inline-flex items-center gap-1.5 rounded-[6px] border px-3 py-1 text-xs shadow-sm'
                      >
                        <Check className='text-primary h-3.5 w-3.5' />
                        {item}
                      </span>
                    ))}
                  </div>

                  <div className='flex flex-wrap gap-3'>
                    <Button
                      className='bg-primary text-primary-foreground hover:bg-primary/90'
                      onClick={() => {
                        document
                          .querySelector(active ? '#comparison' : '#pricing')
                          ?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'start',
                          })
                      }}
                    >
                      {primaryActionLabel}
                    </Button>
                    <Button
                      variant='secondary'
                      onClick={() => {
                        document.querySelector('#faq')?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        })
                      }}
                    >
                      {t('View details')}
                    </Button>
                    <Button
                      variant='outline'
                      onClick={refreshSubscriptions}
                      disabled={refreshing}
                    >
                      <RefreshCw
                        className={cn('h-4 w-4', refreshing && 'animate-spin')}
                      />
                      {t('Refresh')}
                    </Button>
                  </div>

                  <div className='grid gap-3 sm:grid-cols-3'>
                    <div className='border-border/70 bg-background/80 rounded-[8px] border p-4 shadow-sm'>
                      <div className='text-muted-foreground text-xs tracking-[0.2em] uppercase'>
                        {t('Current plan')}
                      </div>
                      <div className='mt-2 text-base font-semibold'>
                        {currentPlanName}
                      </div>
                    </div>
                    <div className='border-border/70 bg-background/80 rounded-[8px] border p-4 shadow-sm'>
                      <div className='text-muted-foreground text-xs tracking-[0.2em] uppercase'>
                        {t('Valid until')}
                      </div>
                      <div className='mt-2 text-base font-semibold'>
                        {validUntil}
                      </div>
                    </div>
                    <div className='border-border/70 bg-background/80 rounded-[8px] border p-4 shadow-sm'>
                      <div className='text-muted-foreground text-xs tracking-[0.2em] uppercase'>
                        {t('Current rate')}
                      </div>
                      <div className='mt-2 text-base font-semibold'>
                        {active
                          ? t('PRO preferential rate')
                          : t('Standard rate')}
                      </div>
                    </div>
                  </div>
                </div>

                <Card
                  data-card-hover='false'
                  className='border-border/70 bg-background/90 shadow-sm'
                >
                  <CardHeader className='space-y-3'>
                    <div className='flex items-start justify-between gap-3'>
                      <div className='space-y-1'>
                        <CardTitle className='flex items-center gap-2'>
                          <BadgeCheck className='text-primary h-5 w-5' />
                          {t('Current Status')}
                        </CardTitle>
                        <CardDescription>{displayName}</CardDescription>
                      </div>
                      <Badge
                        variant={active ? 'default' : 'secondary'}
                        className='rounded-full'
                      >
                        {active ? t('PRO Member') : t('Standard User')}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className='space-y-4'>
                    <div className='border-border/70 from-background via-background to-primary/5 rounded-[10px] border bg-gradient-to-br p-4'>
                      <GroupIconPreview
                        value=''
                        fallback={displayName.slice(0, 2).toUpperCase()}
                        className='mx-auto max-w-[240px]'
                      />
                    </div>

                    <div className='grid gap-3'>
                      <div className='border-border/70 bg-muted/30 rounded-[8px] border p-4'>
                        <div className='text-muted-foreground text-xs tracking-[0.2em] uppercase'>
                          {t('Current plan')}
                        </div>
                        <div className='mt-2 text-lg font-semibold'>
                          {currentPlanName}
                        </div>
                      </div>
                      <div className='grid gap-3 sm:grid-cols-2'>
                        <div className='border-border/70 rounded-[8px] border p-4'>
                          <div className='text-muted-foreground text-xs tracking-[0.2em] uppercase'>
                            {t('Valid until')}
                          </div>
                          <div className='mt-2 font-semibold'>{validUntil}</div>
                        </div>
                        <div className='border-border/70 rounded-[8px] border p-4'>
                          <div className='text-muted-foreground text-xs tracking-[0.2em] uppercase'>
                            {t('Current rate')}
                          </div>
                          <div className='mt-2 font-semibold'>
                            {active
                              ? t('PRO preferential rate')
                              : t('Standard rate')}
                          </div>
                        </div>
                      </div>
                    </div>

                    <Separator />

                    <div
                      className={cn(
                        'flex items-start gap-3 rounded-[8px] px-4 py-3 text-sm leading-7',
                        statusTone
                      )}
                    >
                      <ShieldCheck className='mt-0.5 h-4 w-4 shrink-0' />
                      <span>{statusDescription}</span>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </section>

            <section className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
              {featureCards.map((item) => (
                <Card
                  key={item.title}
                  data-card-hover='false'
                  className='shadow-sm'
                >
                  <CardContent className='flex gap-3 p-4'>
                    <div className='bg-primary/10 text-primary grid h-10 w-10 shrink-0 place-items-center rounded-[8px]'>
                      <item.icon className='h-5 w-5' />
                    </div>
                    <div>
                      <div className='font-semibold'>{item.title}</div>
                      <p className='text-muted-foreground mt-1 text-sm leading-6'>
                        {item.desc}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </section>

            <section
              id='comparison'
              className='grid scroll-mt-24 items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr]'
            >
              <Card data-card-hover='false' className='text-center shadow-sm'>
                <CardHeader className='space-y-3'>
                  <Badge
                    variant='secondary'
                    className='mx-auto rounded-[5px] px-3 py-1'
                  >
                    {t('Current Status')}
                  </Badge>
                  <GroupIconPreview
                    value=''
                    fallback={t('Standard User')}
                    className='mx-auto max-w-[280px]'
                  />
                  <div className='space-y-1'>
                    <CardTitle>{t('Standard User')}</CardTitle>
                    <CardDescription>
                      {t('Page remains in standard user display.')}
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className='text-muted-foreground space-y-3 text-sm'>
                  {[
                    t('Status information is basic before upgrade.'),
                    t('Validity information is shown after activation.'),
                    t('The account returns to standard display after expiry.'),
                  ].map((item) => (
                    <div
                      key={item}
                      className='bg-muted/60 rounded-[8px] px-4 py-3'
                    >
                      {item}
                    </div>
                  ))}
                </CardContent>
              </Card>

              <div className='flex justify-center py-2 lg:py-0'>
                <div className='bg-background text-primary grid h-11 w-11 place-items-center rounded-[6px] border shadow-sm max-lg:rotate-90'>
                  <ArrowRight className='h-5 w-5' />
                </div>
              </div>

              <Card
                data-card-hover='false'
                className='border-primary/20 from-primary/5 to-background bg-gradient-to-b text-center shadow-sm'
              >
                <CardHeader className='space-y-3'>
                  <Badge className='mx-auto rounded-[5px] px-3 py-1'>
                    {t('PRO Member')}
                  </Badge>
                  <GroupIconPreview
                    value=''
                    fallback='PRO'
                    className='mx-auto max-w-[280px]'
                  />
                  <div className='space-y-1'>
                    <CardTitle>{t('PRO premium member')}</CardTitle>
                    <CardDescription>
                      {t('Page identity display switches to PRO.')}
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className='text-muted-foreground space-y-3 text-sm'>
                  {[
                    t(
                      'PRO base rates are lower and future usage is more cost-efficient.'
                    ),
                    t('Validity period is clearly displayed above.'),
                    t('Status information is easier to understand.'),
                    t('Page identity display switches to PRO.'),
                  ].map((item) => (
                    <div
                      key={item}
                      className='bg-primary/5 rounded-[8px] px-4 py-3'
                    >
                      {item}
                    </div>
                  ))}
                </CardContent>
              </Card>
            </section>

            {!active ? (
              <section className='scroll-mt-24 space-y-4'>
                <div className='flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between'>
                  <div>
                    <h2 className='text-xl font-semibold'>
                      {t('Choose your PRO plan')}
                    </h2>
                    <p className='text-muted-foreground mt-1 text-sm'>
                      {t(
                        'Monthly plans are ideal for first-time upgrades, quarterly plans suit steady use, and annual plans keep PRO active for the long term.'
                      )}
                    </p>
                  </div>
                </div>

                {displayPlans.length > 0 ? (
                  <div className='grid gap-4 xl:grid-cols-3'>
                    {displayPlans.map((item, index) => {
                      const plan = item.plan
                      const planMeta = getPlanDisplayMeta(plan)
                      const planTitle = planMeta.title
                      const price = Number(plan.price_amount || 0).toFixed(2)
                      const limit = Number(plan.max_purchase_per_user || 0)
                      const count = purchaseCountMap.get(plan.id) || 0
                      const reached = limit > 0 && count >= limit
                      const featured = index === 1 || displayPlans.length === 1

                      return (
                        <Card
                          key={plan.id}
                          data-card-hover='false'
                          className={cn(
                            'relative overflow-hidden rounded-[10px] border border-border/70 shadow-sm transition-shadow hover:shadow-md',
                            featured &&
                              'border-primary/40 ring-1 ring-primary/10'
                          )}
                        >
                          {featured && (
                            <div className='absolute top-4 right-4'>
                              <Badge className='rounded-[5px] px-3 py-1'>
                                <Sparkles className='h-3 w-3' />
                                {t('Recommended')}
                              </Badge>
                            </div>
                          )}
                          <CardHeader className='space-y-2 pr-28'>
                            <CardTitle>{planTitle}</CardTitle>
                            {plan.subtitle ? (
                              <CardDescription>
                                {normalizeProText(plan.subtitle)}
                              </CardDescription>
                            ) : null}
                          </CardHeader>
                          <CardContent className='flex h-full flex-col gap-4'>
                            <div className='flex items-end gap-2'>
                              <span className='text-3xl font-bold'>
                                ${price}
                              </span>
                              <span className='text-muted-foreground pb-1 text-sm'>
                                / {formatDuration(plan, t)}
                              </span>
                            </div>
                            <div className='space-y-2 text-sm'>
                              {[
                                ...planMeta.bullets,
                                limit > 0
                                  ? t('Purchase limit: {{count}}/{{limit}}', {
                                      count,
                                      limit,
                                    })
                                  : null,
                              ]
                                .filter((label): label is string =>
                                  Boolean(label)
                                )
                                .map((label) => (
                                  <div
                                    key={label}
                                    className='text-muted-foreground flex items-start gap-2'
                                  >
                                    <Check className='text-primary mt-0.5 h-3.5 w-3.5 shrink-0' />
                                    <span>{label}</span>
                                  </div>
                                ))}
                            </div>
                            <Button
                              className='mt-auto w-full'
                              disabled={reached}
                              onClick={() => {
                                setSelectedPlan(item)
                                setPurchaseOpen(true)
                              }}
                            >
                              {reached
                                ? t('Limit Reached')
                                : planMeta.actionLabel}
                            </Button>
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                ) : (
                  <Card data-card-hover='false' className='shadow-sm'>
                    <CardContent className='py-10 text-center'>
                      <ShieldCheck className='text-muted-foreground mx-auto h-10 w-10' />
                      <h3 className='mt-3 font-semibold'>
                        {active
                          ? t('PRO is already active')
                          : t('No PRO plans available')}
                      </h3>
                      <p className='text-muted-foreground mx-auto mt-2 max-w-md text-sm'>
                        {active
                          ? t(
                              'Your current PRO benefits are active. Purchase options are hidden until the plan expires.'
                            )
                          : t(
                              'Contact the administrator to enable plans for the PRO upgrade page.'
                            )}
                      </p>
                    </CardContent>
                  </Card>
                )}
              </section>
            ) : (
              <section className='scroll-mt-24 space-y-4'>
                <Card data-card-hover='false' className='shadow-sm'>
                  <CardContent className='py-10 text-center'>
                    <ShieldCheck className='text-primary mx-auto h-10 w-10' />
                    <h3 className='mt-3 font-semibold'>
                      {t('PRO is already active')}
                    </h3>
                    <p className='text-muted-foreground mx-auto mt-2 max-w-md text-sm'>
                      {t(
                        'Your current PRO benefits are active. Renewal is available after the plan expires.'
                      )}
                    </p>
                  </CardContent>
                </Card>
              </section>
            )}

            {balanceConversionEnabled && balanceTitle && rawBalanceContent ? (
              <Card data-card-hover='false' className='shadow-sm'>
                <CardHeader>
                  <CardTitle>{balanceTitle}</CardTitle>
                </CardHeader>
                <CardContent>
                  <HtmlContent
                    className='text-muted-foreground text-sm leading-7 whitespace-pre-wrap'
                    content={rawBalanceContent}
                  />
                </CardContent>
              </Card>
            ) : null}

            {faqItems.length > 0 ? (
              <section className='scroll-mt-24 space-y-4'>
                <div>
                  <h2 className='text-xl font-semibold'>
                    {t('Frequently asked questions')}
                  </h2>
                  <p className='text-muted-foreground mt-1 text-sm'>
                    {t('Review the most common details before upgrading.')}
                  </p>
                </div>
                <div className='grid gap-4 lg:grid-cols-2'>
                  {faqItems.map((item) => (
                    <Card
                      key={`${item.question}-${item.answer}`}
                      data-card-hover='false'
                      className='shadow-sm'
                    >
                      <CardContent className='p-4'>
                        <div className='font-semibold'>{item.question}</div>
                        <p className='text-muted-foreground mt-2 text-sm leading-7'>
                          {item.answer}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <SubscriptionPurchaseDialog
        open={purchaseOpen}
        onOpenChange={(open) => {
          setPurchaseOpen(open)
          if (!open) void refreshSubscriptions()
        }}
        plan={selectedPlan}
        displayPlanName={selectedPlanDisplayName}
        enableStripe={!!topupInfo?.enable_stripe_topup}
        enableCreem={!!topupInfo?.enable_creem_topup}
        enableWaffoPancake={!!topupInfo?.enable_waffo_pancake_topup}
        enableOnlineTopUp={!!topupInfo?.enable_online_topup}
        epayMethods={getEpayMethods(topupInfo?.pay_methods)}
        userQuota={authUser?.quota}
        planNameLabel={t('Package name')}
        onPurchaseSuccess={handlePurchaseSuccess}
        purchaseLimit={
          selectedPlan?.plan?.max_purchase_per_user
            ? Number(selectedPlan.plan.max_purchase_per_user)
            : undefined
        }
        purchaseCount={
          selectedPlan?.plan?.id
            ? purchaseCountMap.get(selectedPlan.plan.id)
            : undefined
        }
      />
    </>
  )
}
