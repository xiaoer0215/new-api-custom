import { useNavigate } from '@tanstack/react-router'
import {
  ArrowRight,
  Copy,
  RefreshCw,
  Search,
  Shield,
  TrendingUp,
  Users,
} from 'lucide-react'
/* eslint-disable no-nested-ternary */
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
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  formatBillingCurrencyFromQuota,
  parseBillingAmountToQuota,
  quotaToBillingAmount,
} from '@/lib/currency'
import { formatPercent, formatTimestampToDate } from '@/lib/format'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import {
  createAffiliateWithdrawal,
  getAdminAffiliateInviteRelations,
  getAdminAffiliateRecords,
  getAdminAffiliateSettings,
  getAdminAffiliateTotalRanking,
  getAdminAffiliateWithdrawals,
  getAffiliateCode,
  getAffiliateInvitees,
  getAffiliateLeaderboard,
  getAffiliateRecords,
  getAffiliateSummary,
  getAffiliateWithdrawals,
  reviewAdminAffiliateWithdrawal,
  resetAffiliateCode,
  transferAffiliateQuota,
  updateAdminAffiliateSettings,
} from '../wallet/api'
import {
  generateAffiliateLink,
  getAffiliateAccountTypeLabel,
  getAffiliateTierName,
  maskAffiliateEmail,
  maskAffiliateUsername,
} from '../wallet/lib'
import type {
  AffiliateCommissionTier,
  AffiliateInvitee,
  AffiliateLeaderboardItem,
  AffiliateRecord,
  AffiliateSettings,
  AffiliateSummary,
  AffiliateWithdrawal,
  AdminAffiliateRecord,
  AdminAffiliateTotalRankingItem,
} from '../wallet/types'
import { AffiliateDashboard } from './affiliate-dashboard'

const PAGE_SIZE = 10
const DEFAULT_TIERS: AffiliateCommissionTier[] = [
  { level: 1, min_invites: 0, percentage: 0 },
  { level: 2, min_invites: 10, percentage: 0 },
  { level: 3, min_invites: 30, percentage: 0 },
  { level: 4, min_invites: 100, percentage: 0 },
]

export type AffiliateTabKey =
  | 'activity'
  | 'leaders'
  | 'overview'
  | 'invitees'
  | 'records'
  | 'withdrawals'
  | 'settings'
  | 'admin-ranking'

const AFFILIATE_TAB_PATHS: Record<AffiliateTabKey, string> = {
  activity: 'activity',
  leaders: 'leaders',
  overview: '',
  invitees: 'users',
  records: 'earnings',
  withdrawals: 'withdrawals',
  settings: 'settings',
  'admin-ranking': 'ranking',
}

type WithdrawalFormState = {
  amount: number
  account_type: string
  account_no: string
  account_name: string
  note: string
}

const DEFAULT_WITHDRAWAL_FORM: WithdrawalFormState = {
  amount: 0,
  account_type: 'balance',
  account_no: '',
  account_name: '',
  note: '',
}

function formatQuota(quota?: number | null) {
  return formatBillingCurrencyFromQuota(quota ?? 0)
}

function getAffiliateDateParts(timestamp?: number | null) {
  const text = formatTimestampToDate(timestamp ?? undefined)
  if (text === '-') {
    return { date: '-', time: '-' }
  }
  const [date, time = '-'] = text.split(' ')
  return { date, time }
}

function maskAffiliateOrderNo(value?: string | null) {
  const chars = [...(value || '').trim()]
  if (chars.length === 0) return '-'
  if (chars.includes('*')) return chars.join('')
  if (chars.length <= 6) return `${chars[0]}****${chars.at(-1)}`
  if (chars.length <= 10) {
    return `${chars.slice(0, 2).join('')}****${chars.slice(-2).join('')}`
  }
  return `${chars.slice(0, 4).join('')}****${chars.slice(-4).join('')}`
}

function getAffiliateWithdrawalStatusLabel(
  status: string,
  t: (key: string, options?: Record<string, unknown>) => string
) {
  const labels: Record<string, string> = {
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    paid: 'Paid',
  }
  return t(labels[status] || status)
}

function safeArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

function normalizeTiers(tiers?: AffiliateCommissionTier[] | null) {
  const source = safeArray<AffiliateCommissionTier>(tiers)
  return DEFAULT_TIERS.map((fallback, index) => {
    const tier = source[index] ?? fallback
    return {
      level: index + 1,
      min_invites: Number(tier.min_invites ?? fallback.min_invites) || 0,
      percentage: Number(tier.percentage ?? fallback.percentage) || 0,
    }
  })
}

function EmptyState({
  title,
  description,
}: {
  title: string
  description?: string
}) {
  return (
    <div className='bg-muted/20 flex min-h-32 flex-col items-center justify-center gap-2 rounded-md border border-dashed px-6 py-10 text-center'>
      <p className='text-sm font-medium'>{title}</p>
      {description ? (
        <p className='text-muted-foreground text-xs leading-6'>{description}</p>
      ) : null}
    </div>
  )
}

function AffiliateCashIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox='0 0 24 24'
      fill='none'
      className={className}
      aria-hidden='true'
    >
      <rect
        x='3.5'
        y='6.5'
        width='17'
        height='11'
        rx='2.5'
        stroke='currentColor'
        strokeWidth='1.6'
      />
      <path
        d='M7 10.2h4.2M7 13.8h2.8'
        stroke='currentColor'
        strokeWidth='1.6'
        strokeLinecap='round'
      />
      <circle cx='16.5' cy='12' r='2.2' fill='currentColor' opacity='.35' />
      <path
        d='M16.5 9.2v5.6M15.25 10.6h1.95c.6 0 1.05.34 1.05.88 0 .58-.45.9-1.05.9h-1.4c-.6 0-1.05.32-1.05.9 0 .54.45.88 1.05.88h2'
        stroke='currentColor'
        strokeWidth='.95'
        strokeLinecap='round'
      />
    </svg>
  )
}

function AffiliateCashWatermark({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox='0 0 120 120'
      fill='none'
      className={className}
      aria-hidden='true'
    >
      <text
        x='60'
        y='82'
        textAnchor='middle'
        fontSize='78'
        fontWeight='800'
        fontFamily='Inter, Arial, sans-serif'
        fill='currentColor'
      >
        $
      </text>
    </svg>
  )
}

function StatCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode
  label: string
  value: React.ReactNode
  hint?: string
}) {
  return (
    <Card className='rounded-[8px] border border-slate-200 bg-white shadow-none'>
      <CardContent className='flex min-h-[142px] flex-col justify-center p-5 md:p-6'>
        <p className='mb-2 flex items-center text-base font-medium text-slate-500'>
          <span className='mr-1.5 text-slate-400'>{icon}</span>
          {label}
        </p>
        <div className='text-[32px] leading-tight font-bold tracking-tight text-slate-900'>
          {value}
        </div>
        {hint ? <p className='mt-3 text-sm text-slate-400'>{hint}</p> : null}
      </CardContent>
    </Card>
  )
}

function SectionCard({
  title,
  description,
  action,
  children,
}: {
  title: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card className='rounded-lg border border-slate-200 bg-white shadow-none'>
      <CardHeader className='gap-2'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div>
            <CardTitle className='text-base font-semibold text-slate-900'>
              {title}
            </CardTitle>
            {description ? (
              <CardDescription className='mt-1 text-slate-500'>
                {description}
              </CardDescription>
            ) : null}
          </div>
          {action}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function TablePager({
  currentPage,
  total,
  pageSize,
  onPageChange,
  t,
}: {
  currentPage: number
  total: number
  pageSize: number
  onPageChange: (page: number) => void
  t: (key: string, options?: Record<string, unknown>) => string
}) {
  const totalPages = Math.max(1, Math.ceil(Math.max(total, 0) / pageSize))
  if (total <= pageSize) return null
  return (
    <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
      <p className='text-muted-foreground text-xs sm:text-sm'>
        {t('Page {{current}} / {{total}}', {
          current: currentPage,
          total: totalPages,
        })}
      </p>
      <div className='flex items-center gap-2'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          {t('Previous')}
        </Button>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        >
          {t('Next')}
        </Button>
      </div>
    </div>
  )
}

type AffiliatePageProps = {
  initialTab?: AffiliateTabKey
  basePath?: '/affiliate' | '/console/affiliate'
}

function AffiliateManagementPage({
  initialTab = 'overview',
  basePath = '/affiliate',
}: AffiliatePageProps = {}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const currentUser = useAuthStore((state) => state.auth.user)
  const isAdminUser = (currentUser?.role ?? ROLE.GUEST) >= ROLE.ADMIN

  const [activeTab, setActiveTab] = useState<AffiliateTabKey>(initialTab)
  const [summary, setSummary] = useState<AffiliateSummary | null>(null)
  const [affiliateCode, setAffiliateCode] = useState('')
  const [leaderboard, setLeaderboard] = useState<AffiliateLeaderboardItem[]>([])
  const [records, setRecords] = useState<AffiliateRecord[]>([])
  const [recordsTotal, setRecordsTotal] = useState(0)
  const [recordsPage, setRecordsPage] = useState(1)
  const [invitees, setInvitees] = useState<AffiliateInvitee[]>([])
  const [inviteesTotal, setInviteesTotal] = useState(0)
  const [inviteesPage, setInviteesPage] = useState(1)
  const [inviteesKeyword, setInviteesKeyword] = useState('')
  const [withdrawals, setWithdrawals] = useState<AffiliateWithdrawal[]>([])
  const [withdrawalsTotal, setWithdrawalsTotal] = useState(0)
  const [withdrawalsPage, setWithdrawalsPage] = useState(1)

  const [adminSettings, setAdminSettings] = useState<AffiliateSettings | null>(
    null
  )
  const [adminRanking, setAdminRanking] = useState<
    AdminAffiliateTotalRankingItem[]
  >([])
  const [adminRankingTotal, setAdminRankingTotal] = useState(0)
  const [adminRankingPage, setAdminRankingPage] = useState(1)
  const [adminRankingKeyword, setAdminRankingKeyword] = useState('')
  const [adminRecords, setAdminRecords] = useState<AdminAffiliateRecord[]>([])
  const [adminRecordsTotal, setAdminRecordsTotal] = useState(0)
  const [adminRecordsPage, setAdminRecordsPage] = useState(1)
  const [adminRecordsKeyword, setAdminRecordsKeyword] = useState('')
  const [adminInviteRelations, setAdminInviteRelations] = useState<
    AffiliateInvitee[]
  >([])
  const [adminInviteRelationsTotal, setAdminInviteRelationsTotal] = useState(0)
  const [adminInviteRelationsPage, setAdminInviteRelationsPage] = useState(1)
  const [adminInviteRelationsKeyword, setAdminInviteRelationsKeyword] =
    useState('')
  const [adminWithdrawals, setAdminWithdrawals] = useState<
    AffiliateWithdrawal[]
  >([])
  const [adminWithdrawalsTotal, setAdminWithdrawalsTotal] = useState(0)
  const [adminWithdrawalsPage, setAdminWithdrawalsPage] = useState(1)
  const [adminWithdrawalsKeyword, setAdminWithdrawalsKeyword] = useState('')
  const [adminWithdrawalsStatus, setAdminWithdrawalsStatus] = useState('all')

  const [, setLoadingSummary] = useState(false)
  const [loadingRecords, setLoadingRecords] = useState(false)
  const [loadingInvitees, setLoadingInvitees] = useState(false)
  const [loadingWithdrawals, setLoadingWithdrawals] = useState(false)
  const [, setLoadingAdminSettings] = useState(false)
  const [loadingAdminRanking, setLoadingAdminRanking] = useState(false)
  const [loadingAdminRecords, setLoadingAdminRecords] = useState(false)
  const [loadingAdminInviteRelations, setLoadingAdminInviteRelations] =
    useState(false)
  const [loadingAdminWithdrawals, setLoadingAdminWithdrawals] = useState(false)

  const [savingSettings, setSavingSettings] = useState(false)
  const [transferDialogOpen, setTransferDialogOpen] = useState(false)
  const [resetCodeDialogOpen, setResetCodeDialogOpen] = useState(false)
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false)
  const [submittingTransfer, setSubmittingTransfer] = useState(false)
  const [transferAmount, setTransferAmount] = useState(0)
  const [withdrawForm, setWithdrawForm] = useState<WithdrawalFormState>(
    DEFAULT_WITHDRAWAL_FORM
  )
  const [reviewWithdrawalId, setReviewWithdrawalId] = useState<number | null>(
    null
  )
  const [reviewWithdrawalStatus, setReviewWithdrawalStatus] = useState<
    'approved' | 'rejected' | 'paid'
  >('approved')
  const [reviewWithdrawalNote, setReviewWithdrawalNote] = useState('')

  useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  const selectAffiliateTab = useCallback(
    (tab: AffiliateTabKey) => {
      setActiveTab(tab)
      const section = AFFILIATE_TAB_PATHS[tab]
      const href = section ? `${basePath}/${section}` : basePath
      void navigate({ to: href as never })
    },
    [basePath, navigate]
  )

  const refreshLink = useMemo(() => {
    if (!affiliateCode) return ''
    return generateAffiliateLink(affiliateCode)
  }, [affiliateCode])

  const nextTier = summary?.next_affiliate_tier
  const tierCards = useMemo(
    () => normalizeTiers(summary?.affiliate_commission_tiers),
    [summary?.affiliate_commission_tiers]
  )
  const currentTierProgress = useMemo(() => {
    if (!summary) return 0
    const currentMin = summary.current_affiliate_tier?.min_invites ?? 0
    if (!nextTier || nextTier.min_invites <= currentMin) return 100
    return Math.min(
      100,
      Math.max(
        0,
        ((summary.aff_count - currentMin) /
          (nextTier.min_invites - currentMin)) *
          100
      )
    )
  }, [summary, nextTier])
  const balanceWithdrawEnabled =
    summary?.affiliate_withdraw_balance_enabled ?? true
  const alipayWithdrawEnabled =
    summary?.affiliate_withdraw_alipay_enabled ?? true
  const usdtWithdrawEnabled = summary?.affiliate_withdraw_usdt_enabled ?? true
  const leaderboardEnabled = summary?.affiliate_leaderboard_enabled ?? true
  const canTransfer = summary?.affiliate_transfer_enabled ?? true
  const canWithdraw = summary?.affiliate_withdraw_enabled ?? true
  const resetLimit = Math.max(
    0,
    Number(summary?.affiliate_code_reset_limit ?? 1)
  )
  const resetCount = Math.max(
    0,
    Number(summary?.affiliate_code_reset_count ?? 0)
  )
  const resetRemaining = Math.max(
    0,
    Number(summary?.affiliate_code_reset_remaining ?? resetLimit - resetCount)
  )
  const resetBonus = Math.max(
    0,
    Number(summary?.affiliate_code_reset_bonus ?? 0)
  )
  const canShowResetCode = resetLimit > 0
  const inviteeCommissionByUser = useMemo(() => {
    const result = new Map<number, number>()
    for (const row of records) {
      result.set(
        row.user_id,
        (result.get(row.user_id) ?? 0) + row.commission_quota
      )
    }
    return result
  }, [records])
  const visibleInvitees = useMemo(() => {
    const keyword = inviteesKeyword.trim().toLowerCase()
    if (!keyword) return invitees
    return invitees.filter((row) => {
      const searchable = [
        row.invitee_username,
        row.invitee_display_name,
        row.invitee_email,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return searchable.includes(keyword)
    })
  }, [invitees, inviteesKeyword])
  const maskedInviteeByUserId = useMemo(() => {
    const result = new Map<number, { primary: string; secondary: string }>()
    for (const row of invitees) {
      const maskedName = maskAffiliateUsername(
        row.invitee_display_name || row.invitee_username || ''
      )
      const maskedEmail = row.invitee_email
        ? maskAffiliateEmail(row.invitee_email)
        : ''
      result.set(row.invitee_id, {
        primary: maskedName || maskedEmail || '-',
        secondary: maskedName && maskedEmail ? maskedEmail : '',
      })
    }
    return result
  }, [invitees])
  const recordsStats = useMemo(() => {
    const now = new Date()
    const todayKey = now.toISOString().slice(0, 10)
    const monthKey = todayKey.slice(0, 7)
    return records.reduce(
      (acc, row) => {
        const date = new Date(row.created_at * 1000)
        const rowDateKey = date.toISOString().slice(0, 10)
        const rowMonthKey = rowDateKey.slice(0, 7)
        if (rowDateKey === todayKey) {
          acc.today += row.commission_quota
        }
        if (rowMonthKey === monthKey) {
          acc.month += row.commission_quota
          acc.monthRecords += 1
        }
        return acc
      },
      { today: 0, month: 0, monthRecords: 0 }
    )
  }, [records])

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true)
    try {
      const res = await getAffiliateSummary()
      if (res.success && res.data) setSummary(res.data)
      else toast.error(t(res.message || 'Failed to load affiliate summary'))
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Failed to load affiliate summary'
      )
    } finally {
      setLoadingSummary(false)
    }
  }, [t])

  const loadCode = useCallback(async () => {
    try {
      const res = await getAffiliateCode()
      if (res.success && res.data) setAffiliateCode(res.data)
    } catch {
      // silent
    }
  }, [])

  const loadRecords = useCallback(
    async (page = 1) => {
      setLoadingRecords(true)
      try {
        const res = await getAffiliateRecords(page, PAGE_SIZE)
        if (res.success && res.data) {
          setRecords(safeArray<AffiliateRecord>(res.data.items))
          setRecordsTotal(Number(res.data.total || 0))
          setRecordsPage(page)
        } else {
          toast.error(t(res.message || 'Failed to load affiliate records'))
        }
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : 'Failed to load affiliate records'
        )
      } finally {
        setLoadingRecords(false)
      }
    },
    [t]
  )

  const loadInvitees = useCallback(
    async (page = 1) => {
      setLoadingInvitees(true)
      try {
        const res = await getAffiliateInvitees(page, PAGE_SIZE)
        if (res.success && res.data) {
          setInvitees(safeArray<AffiliateInvitee>(res.data.items))
          setInviteesTotal(Number(res.data.total || 0))
          setInviteesPage(page)
        } else {
          toast.error(t(res.message || 'Failed to load invitees'))
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to load invitees'
        )
      } finally {
        setLoadingInvitees(false)
      }
    },
    [t]
  )

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await getAffiliateLeaderboard(10)
      if (res.success && res.data) {
        setLeaderboard(safeArray<AffiliateLeaderboardItem>(res.data.items))
      }
    } catch {
      // silent
    }
  }, [])

  const loadWithdrawals = useCallback(
    async (page = 1) => {
      setLoadingWithdrawals(true)
      try {
        const res = await getAffiliateWithdrawals(page, PAGE_SIZE)
        if (res.success && res.data) {
          setWithdrawals(safeArray<AffiliateWithdrawal>(res.data.items))
          setWithdrawalsTotal(Number(res.data.total || 0))
          setWithdrawalsPage(page)
        } else {
          toast.error(t(res.message || 'Failed to load withdrawals'))
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to load withdrawals'
        )
      } finally {
        setLoadingWithdrawals(false)
      }
    },
    [t]
  )

  const loadAdminSettings = useCallback(async () => {
    if (!isAdminUser) return
    setLoadingAdminSettings(true)
    try {
      const res = await getAdminAffiliateSettings()
      if (res.success && res.data) setAdminSettings(res.data)
      else toast.error(t(res.message || 'Failed to load settings'))
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to load settings'
      )
    } finally {
      setLoadingAdminSettings(false)
    }
  }, [isAdminUser, t])

  const loadAdminRanking = useCallback(
    async (page = 1, keyword = adminRankingKeyword) => {
      if (!isAdminUser) return
      setLoadingAdminRanking(true)
      try {
        const res = await getAdminAffiliateTotalRanking(
          page,
          PAGE_SIZE,
          keyword
        )
        if (res.success && res.data) {
          setAdminRanking(
            safeArray<AdminAffiliateTotalRankingItem>(res.data.items)
          )
          setAdminRankingTotal(Number(res.data.total || 0))
          setAdminRankingPage(page)
        } else {
          toast.error(t(res.message || 'Failed to load ranking'))
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to load ranking'
        )
      } finally {
        setLoadingAdminRanking(false)
      }
    },
    [adminRankingKeyword, isAdminUser, t]
  )

  const loadAdminRecords = useCallback(
    async (page = 1, keyword = adminRecordsKeyword) => {
      if (!isAdminUser) return
      setLoadingAdminRecords(true)
      try {
        const res = await getAdminAffiliateRecords(page, PAGE_SIZE, keyword)
        if (res.success && res.data) {
          setAdminRecords(safeArray<AdminAffiliateRecord>(res.data.items))
          setAdminRecordsTotal(Number(res.data.total || 0))
          setAdminRecordsPage(page)
        } else {
          toast.error(t(res.message || 'Failed to load commission records'))
        }
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : 'Failed to load commission records'
        )
      } finally {
        setLoadingAdminRecords(false)
      }
    },
    [adminRecordsKeyword, isAdminUser, t]
  )

  const loadAdminInviteRelations = useCallback(
    async (page = 1, keyword = adminInviteRelationsKeyword) => {
      if (!isAdminUser) return
      setLoadingAdminInviteRelations(true)
      try {
        const res = await getAdminAffiliateInviteRelations(
          page,
          PAGE_SIZE,
          keyword
        )
        if (res.success && res.data) {
          setAdminInviteRelations(safeArray<AffiliateInvitee>(res.data.items))
          setAdminInviteRelationsTotal(Number(res.data.total || 0))
          setAdminInviteRelationsPage(page)
        } else {
          toast.error(t(res.message || 'Failed to load invite relations'))
        }
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : 'Failed to load invite relations'
        )
      } finally {
        setLoadingAdminInviteRelations(false)
      }
    },
    [adminInviteRelationsKeyword, isAdminUser, t]
  )

  const loadAdminWithdrawals = useCallback(
    async (
      page = 1,
      keyword = adminWithdrawalsKeyword,
      status = adminWithdrawalsStatus
    ) => {
      if (!isAdminUser) return
      setLoadingAdminWithdrawals(true)
      try {
        const res = await getAdminAffiliateWithdrawals(
          page,
          PAGE_SIZE,
          keyword,
          status === 'all' ? undefined : status
        )
        if (res.success && res.data) {
          setAdminWithdrawals(safeArray<AffiliateWithdrawal>(res.data.items))
          setAdminWithdrawalsTotal(Number(res.data.total || 0))
          setAdminWithdrawalsPage(page)
        } else {
          toast.error(t(res.message || 'Failed to load withdrawals'))
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to load withdrawals'
        )
      } finally {
        setLoadingAdminWithdrawals(false)
      }
    },
    [adminWithdrawalsKeyword, adminWithdrawalsStatus, isAdminUser, t]
  )

  const reloadAll = useCallback(async () => {
    await Promise.all([
      loadSummary(),
      loadCode(),
      loadRecords(recordsPage),
      loadInvitees(inviteesPage),
      loadLeaderboard(),
      loadWithdrawals(withdrawalsPage),
      isAdminUser ? loadAdminSettings() : Promise.resolve(),
      isAdminUser
        ? loadAdminRanking(adminRankingPage, adminRankingKeyword)
        : Promise.resolve(),
      isAdminUser
        ? loadAdminRecords(adminRecordsPage, adminRecordsKeyword)
        : Promise.resolve(),
      isAdminUser
        ? loadAdminInviteRelations(
            adminInviteRelationsPage,
            adminInviteRelationsKeyword
          )
        : Promise.resolve(),
      isAdminUser
        ? loadAdminWithdrawals(
            adminWithdrawalsPage,
            adminWithdrawalsKeyword,
            adminWithdrawalsStatus
          )
        : Promise.resolve(),
    ])
  }, [
    adminInviteRelationsKeyword,
    adminInviteRelationsPage,
    adminRankingKeyword,
    adminRankingPage,
    adminRecordsKeyword,
    adminRecordsPage,
    adminWithdrawalsKeyword,
    adminWithdrawalsPage,
    adminWithdrawalsStatus,
    isAdminUser,
    inviteesPage,
    loadAdminInviteRelations,
    loadAdminRanking,
    loadAdminRecords,
    loadAdminSettings,
    loadAdminWithdrawals,
    loadCode,
    loadLeaderboard,
    loadInvitees,
    loadRecords,
    loadSummary,
    loadWithdrawals,
    recordsPage,
    withdrawalsPage,
  ])

  useEffect(() => {
    void reloadAll()
  }, [reloadAll])

  useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  const handleCopyLink = useCallback(async () => {
    if (!refreshLink) return
    try {
      await navigator.clipboard.writeText(refreshLink)
      toast.success(t('Copied'))
    } catch {
      toast.error(t('Copy failed'))
    }
  }, [refreshLink, t])

  const handleResetCode = useCallback(async () => {
    if (resetLimit <= 0) {
      toast.error(t('Invitation code reset is disabled'))
      return
    }
    if (resetRemaining <= 0) {
      toast.error(t('Invitation code reset limit reached'))
      setResetCodeDialogOpen(false)
      return
    }
    try {
      const res = await resetAffiliateCode()
      if (res.success && res.data) {
        setAffiliateCode(res.data)
        await loadSummary()
        toast.success(t('Invitation code reset'))
      } else {
        toast.error(t(res.message || 'Failed to reset invitation code'))
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t('Failed to reset invitation code')
      )
    } finally {
      setResetCodeDialogOpen(false)
    }
  }, [loadSummary, resetLimit, resetRemaining, t])

  const submitWithdrawal = useCallback(async () => {
    if (!summary) return
    const requestedQuota = parseBillingAmountToQuota(withdrawForm.amount)
    if (requestedQuota <= 0) {
      toast.error(t('Enter a valid amount'))
      return
    }
    if (summary.aff_quota <= 0 || requestedQuota > summary.aff_quota + 1) {
      toast.error(t('Affiliate balance is insufficient'))
      return
    }
    const quota = Math.min(requestedQuota, summary.aff_quota)
    if (quota < summary.affiliate_min_withdraw_quota) {
      toast.error(t('Below minimum withdraw amount'))
      return
    }
    if (!withdrawForm.account_type) {
      toast.error(t('Select a withdraw method'))
      return
    }
    if (
      withdrawForm.account_type !== 'balance' &&
      !withdrawForm.account_no.trim()
    ) {
      toast.error(t('Account details are required'))
      return
    }

    setSubmittingWithdrawal(true)
    try {
      const res = await createAffiliateWithdrawal({
        amount: quota,
        account_type: withdrawForm.account_type,
        account_no: withdrawForm.account_no.trim(),
        account_name: withdrawForm.account_name.trim() || undefined,
        note: withdrawForm.note.trim() || undefined,
      })
      if (res.success) {
        toast.success(t('Withdrawal request sent'))
        await Promise.all([loadSummary(), loadWithdrawals(withdrawalsPage)])
      } else {
        toast.error(t(res.message || 'Failed to submit withdrawal'))
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to submit withdrawal'
      )
    } finally {
      setSubmittingWithdrawal(false)
    }
  }, [loadSummary, loadWithdrawals, t, summary, withdrawForm, withdrawalsPage])

  const submitTransfer = useCallback(async () => {
    if (!summary) return
    const quota = parseBillingAmountToQuota(transferAmount)
    if (quota <= 0) {
      toast.error('Enter a valid amount')
      return
    }

    setSubmittingTransfer(true)
    try {
      const res = await transferAffiliateQuota({ quota })
      if (res.success) {
        toast.success(t('Transfer completed'))
        setTransferDialogOpen(false)
        setTransferAmount(0)
        await Promise.all([loadSummary(), loadRecords(recordsPage)])
      } else {
        toast.error(t(res.message || 'Failed to transfer'))
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to transfer')
    } finally {
      setSubmittingTransfer(false)
    }
  }, [loadRecords, loadSummary, recordsPage, summary, t, transferAmount])

  const saveAdminSettings = useCallback(async () => {
    if (!adminSettings) return
    const holdDays = adminSettings.affiliate_hold_days ?? 7
    if (!Number.isInteger(holdDays) || holdDays < 0 || holdDays > 365) {
      toast.error(t('Enter a whole number from 0 to 365.'))
      return
    }
    setSavingSettings(true)
    try {
      const res = await updateAdminAffiliateSettings(adminSettings)
      if (res.success && res.data) {
        setAdminSettings(res.data)
        toast.success(t('Settings saved'))
        await Promise.all([loadSummary(), loadAdminSettings()])
      } else {
        toast.error(t(res.message || 'Failed to save settings'))
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to save settings'
      )
    } finally {
      setSavingSettings(false)
    }
  }, [adminSettings, loadAdminSettings, loadSummary, t])

  const reviewWithdrawal = useCallback(
    async (id: number, status: 'approved' | 'rejected' | 'paid') => {
      setLoadingAdminWithdrawals(true)
      try {
        const res = await reviewAdminAffiliateWithdrawal(id, {
          status,
          review_note: reviewWithdrawalNote.trim() || undefined,
        })
        if (res.success) {
          toast.success(t('Review submitted'))
          setReviewWithdrawalId(null)
          setReviewWithdrawalNote('')
          await Promise.all([
            loadSummary(),
            loadAdminWithdrawals(
              adminWithdrawalsPage,
              adminWithdrawalsKeyword,
              adminWithdrawalsStatus
            ),
          ])
        } else {
          toast.error(t(res.message || 'Failed to review withdrawal'))
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to review withdrawal'
        )
      } finally {
        setLoadingAdminWithdrawals(false)
      }
    },
    [
      adminWithdrawalsKeyword,
      adminWithdrawalsPage,
      adminWithdrawalsStatus,
      loadAdminWithdrawals,
      loadSummary,
      reviewWithdrawalNote,
      t,
    ]
  )

  const adminPanel = useMemo(() => {
    if (!isAdminUser) return null

    return (
      <Tabs defaultValue='admin-settings' className='space-y-4'>
        <TabsList className='w-full flex-wrap justify-start gap-2 bg-transparent p-0'>
          <TabsTrigger value='admin-settings'>{t('Settings')}</TabsTrigger>
          <TabsTrigger value='admin-ranking'>{t('Ranking')}</TabsTrigger>
          <TabsTrigger value='admin-withdrawals'>
            {t('Withdrawals')}
          </TabsTrigger>
          <TabsTrigger value='admin-records'>{t('Records')}</TabsTrigger>
          <TabsTrigger value='admin-relations'>
            {t('Invite Relations')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value='admin-settings' className='space-y-4'>
          <div className='grid gap-4 xl:grid-cols-[1fr_1.1fr]'>
            <SectionCard
              title={t('System switches')}
              description={t(
                'Control whether affiliate entry points and rewards are visible.'
              )}
              action={
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => void loadAdminSettings()}
                >
                  <RefreshCw className='mr-2 size-4' />
                  {t('Refresh')}
                </Button>
              }
            >
              <div className='space-y-4'>
                {[
                  ['affiliate_enabled', 'Affiliate enabled'],
                  [
                    'affiliate_user_default_visible',
                    'Visible to users by default',
                  ],
                  ['affiliate_transfer_enabled', 'Transfer enabled'],
                  ['affiliate_withdraw_enabled', 'Withdraw enabled'],
                  ['affiliate_withdraw_balance_enabled', 'Balance withdraw'],
                  ['affiliate_withdraw_alipay_enabled', 'Alipay withdraw'],
                  ['affiliate_withdraw_usdt_enabled', 'USDT withdraw'],
                  ['affiliate_leaderboard_enabled', 'Leaderboard enabled'],
                  [
                    'affiliate_backfill_historical_topup_enabled',
                    'Backfill historical topups',
                  ],
                ].map(([key, label]) => (
                  <div
                    key={key}
                    className='flex items-center justify-between gap-4 rounded-lg border px-3 py-2'
                  >
                    <div className='min-w-0'>
                      <span className='text-sm font-medium'>{t(label)}</span>
                    </div>
                    <Switch
                      checked={Boolean(
                        (adminSettings as Record<string, unknown> | null)?.[key]
                      )}
                      onCheckedChange={(checked) =>
                        setAdminSettings((prev) =>
                          prev
                            ? {
                                ...prev,
                                [key]: checked,
                              }
                            : prev
                        )
                      }
                    />
                  </div>
                ))}

                <div className='grid gap-3 sm:grid-cols-2'>
                  <div className='space-y-2'>
                    <Label>{t('Min withdraw amount')}</Label>
                    <Input
                      type='number'
                      min={0}
                      value={quotaToBillingAmount(
                        adminSettings?.affiliate_min_withdraw_quota || 0
                      )}
                      onChange={(event) =>
                        setAdminSettings((prev) =>
                          prev
                            ? {
                                ...prev,
                                affiliate_min_withdraw_quota:
                                  parseBillingAmountToQuota(
                                    Number(event.target.value || 0)
                                  ),
                              }
                            : prev
                        )
                      }
                    />
                  </div>
                  <div className='space-y-2'>
                    <Label>{t('Invitation code reset limit')}</Label>
                    <Input
                      type='number'
                      min={0}
                      step={1}
                      value={adminSettings?.affiliate_code_reset_limit ?? 1}
                      onChange={(event) =>
                        setAdminSettings((prev) =>
                          prev
                            ? {
                                ...prev,
                                affiliate_code_reset_limit: Math.max(
                                  0,
                                  Number.parseInt(event.target.value, 10) || 0
                                ),
                              }
                            : prev
                        )
                      }
                    />
                    <p className='text-muted-foreground text-xs'>
                      {t('0 hides the reset invitation code button.')}
                    </p>
                  </div>
                  <div className='space-y-2'>
                    <Label>{t('Repeat recharge commission')}</Label>
                    <Input readOnly value='5%' />
                  </div>
                  <div className='space-y-2'>
                    <Label htmlFor='affiliate-hold-days'>
                      {t('Commission hold period (days)')}
                    </Label>
                    <Input
                      id='affiliate-hold-days'
                      type='number'
                      min={0}
                      max={365}
                      step={1}
                      value={
                        Number.isFinite(adminSettings?.affiliate_hold_days ?? 7)
                          ? (adminSettings?.affiliate_hold_days ?? 7)
                          : ''
                      }
                      onChange={(event) =>
                        setAdminSettings((prev) =>
                          prev
                            ? {
                                ...prev,
                                affiliate_hold_days:
                                  event.target.value === ''
                                    ? Number.NaN
                                    : Number(event.target.value),
                              }
                            : prev
                        )
                      }
                    />
                    <p className='text-muted-foreground text-xs leading-5'>
                      {t(
                        'Applies to new commissions only. Set 0 for immediate availability. Existing release dates and settled earnings stay unchanged.'
                      )}
                    </p>
                  </div>
                </div>
                <div className='space-y-2'>
                  <Label>{t('Withdrawal notice')}</Label>
                  <Textarea
                    value={adminSettings?.affiliate_withdraw_notice ?? ''}
                    onChange={(event) =>
                      setAdminSettings((prev) =>
                        prev
                          ? {
                              ...prev,
                              affiliate_withdraw_notice: event.target.value,
                            }
                          : prev
                      )
                    }
                    placeholder={t('Optional withdrawal notice')}
                    rows={3}
                  />
                </div>
              </div>
            </SectionCard>

            <SectionCard
              title={t('Referral rules')}
              description={t('Calculated per friend. No referral tiers.')}
            >
              <div className='grid grid-cols-2 gap-4'>
                <div className='rounded-md border p-4'>
                  <p className='text-muted-foreground text-sm'>
                    {t('First recharge commission')}
                  </p>
                  <p className='mt-3 text-3xl font-semibold'>10%</p>
                </div>
                <div className='rounded-md border p-4'>
                  <p className='text-muted-foreground text-sm'>
                    {t('Repeat recharge commission')}
                  </p>
                  <p className='mt-3 text-3xl font-semibold'>5%</p>
                </div>
              </div>
              <p className='text-muted-foreground mt-4 text-sm leading-6'>
                {t(
                  'Historical commissions keep their recorded rates. Gift credits and redemption codes do not earn commission.'
                )}
              </p>
              <Button
                className='mt-4'
                disabled={savingSettings}
                onClick={() => void saveAdminSettings()}
              >
                {savingSettings ? <Spinner /> : t('Save settings')}
              </Button>
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value='admin-ranking' className='space-y-4'>
          <SectionCard
            title={t('Ranking')}
            description={t('Admin-wide ranking across all users.')}
            action={
              <div className='flex flex-wrap items-center gap-2'>
                <Input
                  className='w-56'
                  value={adminRankingKeyword}
                  onChange={(event) =>
                    setAdminRankingKeyword(event.target.value)
                  }
                  placeholder={t('Search user')}
                />
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => void loadAdminRanking(1, adminRankingKeyword)}
                >
                  <RefreshCw className='mr-2 size-4' />
                  {t('Refresh')}
                </Button>
              </div>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('Rank')}</TableHead>
                  <TableHead>{t('User')}</TableHead>
                  <TableHead>{t('Referral rules')}</TableHead>
                  <TableHead>{t('Invites')}</TableHead>
                  <TableHead className='text-right'>
                    {t('Historical earnings')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loadingAdminRanking ? (
                  <TableRow>
                    <TableCell colSpan={5} className='py-10 text-center'>
                      <Spinner className='mx-auto size-5' />
                    </TableCell>
                  </TableRow>
                ) : adminRanking.length > 0 ? (
                  adminRanking.map((row) => (
                    <TableRow key={row.user_id}>
                      <TableCell>#{row.rank}</TableCell>
                      <TableCell className='font-medium'>
                        <div>
                          {row.display_name ||
                            row.username ||
                            `User #${row.user_id}`}
                        </div>
                        <div className='text-xs font-normal text-slate-400'>
                          ID: {row.user_id}
                        </div>
                      </TableCell>
                      <TableCell>10% / 5%</TableCell>
                      <TableCell>{row.invite_count}</TableCell>
                      <TableCell className='text-right'>
                        {formatQuota(row.aff_history_quota)}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <EmptyState
                        title={t('No ranking data')}
                        description={t('Try another keyword or refresh later.')}
                      />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <TablePager
              currentPage={adminRankingPage}
              total={adminRankingTotal}
              pageSize={PAGE_SIZE}
              onPageChange={(page) =>
                void loadAdminRanking(page, adminRankingKeyword)
              }
              t={t}
            />
          </SectionCard>
        </TabsContent>

        <TabsContent value='admin-withdrawals' className='space-y-4'>
          <SectionCard
            title={t('Withdrawal review')}
            description={t('Review pending affiliate withdrawal requests.')}
            action={
              <div className='flex flex-wrap items-center gap-2'>
                <Select
                  value={adminWithdrawalsStatus}
                  onValueChange={(value) => {
                    const nextStatus = value ?? 'all'
                    setAdminWithdrawalsStatus(nextStatus)
                    void loadAdminWithdrawals(
                      1,
                      adminWithdrawalsKeyword,
                      nextStatus
                    )
                  }}
                >
                  <SelectTrigger className='w-36'>
                    <SelectValue placeholder={t('Status')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value='all'>{t('All')}</SelectItem>
                    <SelectItem value='pending'>{t('Pending')}</SelectItem>
                    <SelectItem value='approved'>{t('Approved')}</SelectItem>
                    <SelectItem value='paid'>{t('Paid')}</SelectItem>
                    <SelectItem value='rejected'>{t('Rejected')}</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  className='w-56'
                  value={adminWithdrawalsKeyword}
                  onChange={(event) =>
                    setAdminWithdrawalsKeyword(event.target.value)
                  }
                  placeholder={t('Search account')}
                />
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() =>
                    void loadAdminWithdrawals(
                      1,
                      adminWithdrawalsKeyword,
                      adminWithdrawalsStatus
                    )
                  }
                >
                  <RefreshCw className='mr-2 size-4' />
                  {t('Refresh')}
                </Button>
              </div>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('User')}</TableHead>
                  <TableHead>{t('Amount')}</TableHead>
                  <TableHead>{t('Method')}</TableHead>
                  <TableHead>{t('Withdrawal Account')}</TableHead>
                  <TableHead>{t('Account name')}</TableHead>
                  <TableHead>{t('Note')}</TableHead>
                  <TableHead>{t('Status')}</TableHead>
                  <TableHead>{t('Created')}</TableHead>
                  <TableHead className='text-right'>{t('Action')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loadingAdminWithdrawals ? (
                  <TableRow>
                    <TableCell colSpan={9} className='py-10 text-center'>
                      <Spinner className='mx-auto size-5' />
                    </TableCell>
                  </TableRow>
                ) : adminWithdrawals.length > 0 ? (
                  adminWithdrawals.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className='max-w-44 font-medium'>
                        <div className='truncate'>
                          {row.user_display_name ||
                            row.user_username ||
                            `User #${row.user_id}`}
                        </div>
                        {row.user_display_name && row.user_username ? (
                          <div className='text-muted-foreground truncate text-xs font-normal'>
                            {row.user_username}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>{formatQuota(row.amount)}</TableCell>
                      <TableCell>
                        {getAffiliateAccountTypeLabel(row.account_type, t)}
                      </TableCell>
                      <TableCell className='max-w-48 text-xs break-all'>
                        {row.account_no || '-'}
                      </TableCell>
                      <TableCell className='max-w-36 truncate'>
                        {row.account_name || '-'}
                      </TableCell>
                      <TableCell className='max-w-52 text-xs break-words whitespace-pre-wrap'>
                        {row.note || row.review_note || '-'}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            row.status === 'rejected'
                              ? 'destructive'
                              : row.status === 'paid'
                                ? 'default'
                                : 'outline'
                          }
                        >
                          {getAffiliateWithdrawalStatusLabel(row.status, t)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {formatTimestampToDate(row.created_at)}
                      </TableCell>
                      <TableCell className='text-right'>
                        {row.status === 'pending' ||
                        row.status === 'approved' ? (
                          <Button
                            size='sm'
                            variant='outline'
                            onClick={() => {
                              setReviewWithdrawalId(row.id)
                              setReviewWithdrawalStatus('approved')
                              setReviewWithdrawalNote('')
                            }}
                          >
                            {t('Review')}
                          </Button>
                        ) : (
                          <span className='text-muted-foreground text-xs'>
                            {t('Completed')}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={9}>
                      <EmptyState title={t('No withdrawals found')} />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <TablePager
              currentPage={adminWithdrawalsPage}
              total={adminWithdrawalsTotal}
              pageSize={PAGE_SIZE}
              onPageChange={(page) =>
                void loadAdminWithdrawals(
                  page,
                  adminWithdrawalsKeyword,
                  adminWithdrawalsStatus
                )
              }
              t={t}
            />
          </SectionCard>
        </TabsContent>

        <TabsContent value='admin-records' className='space-y-4'>
          <SectionCard
            title={t('Commission records')}
            description={t('Commission rows generated from top-ups.')}
            action={
              <div className='flex flex-wrap items-center gap-2'>
                <Input
                  className='w-56'
                  value={adminRecordsKeyword}
                  onChange={(event) =>
                    setAdminRecordsKeyword(event.target.value)
                  }
                  placeholder={t('Search order / user')}
                />
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => void loadAdminRecords(1, adminRecordsKeyword)}
                >
                  <RefreshCw className='mr-2 size-4' />
                  {t('Refresh')}
                </Button>
              </div>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('User')}</TableHead>
                  <TableHead>{t('Inviter')}</TableHead>
                  <TableHead>{t('Top-up quota')}</TableHead>
                  <TableHead>{t('Commission')}</TableHead>
                  <TableHead>{t('Trade no')}</TableHead>
                  <TableHead>{t('Created')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loadingAdminRecords ? (
                  <TableRow>
                    <TableCell colSpan={6} className='py-10 text-center'>
                      <Spinner className='mx-auto size-5' />
                    </TableCell>
                  </TableRow>
                ) : adminRecords.length > 0 ? (
                  adminRecords.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className='font-medium'>
                        {row.user_display_name ||
                          row.user_username ||
                          `User #${row.user_id}`}
                      </TableCell>
                      <TableCell>
                        {row.inviter_display_name ||
                          row.inviter_username ||
                          `User #${row.inviter_id}`}
                      </TableCell>
                      <TableCell>{formatQuota(row.top_up_quota)}</TableCell>
                      <TableCell>
                        {formatQuota(
                          Math.max(
                            0,
                            row.commission_quota - (row.reversed_quota ?? 0)
                          )
                        )}{' '}
                        <span className='text-muted-foreground text-xs'>
                          ({formatPercent(row.commission_percentage_snapshot)})
                        </span>
                        <div className='text-muted-foreground mt-1 text-xs'>
                          {t(
                            row.state === 'frozen'
                              ? 'Held earnings'
                              : row.state === 'reversed'
                                ? 'Reversed commission'
                                : 'Settled'
                          )}
                          {row.state === 'frozen' && !!row.available_at && (
                            <div>
                              {t('Available from')}:{' '}
                              {formatTimestampToDate(row.available_at)}
                            </div>
                          )}
                          {(row.reversed_quota ?? 0) > 0 && (
                            <div>
                              {t('Reversed commission')}:{' '}
                              {formatQuota(row.reversed_quota ?? 0)}
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className='font-mono text-xs'>
                        {row.trade_no}
                      </TableCell>
                      <TableCell>
                        {formatTimestampToDate(row.created_at)}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <EmptyState title={t('No commission records found')} />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <TablePager
              currentPage={adminRecordsPage}
              total={adminRecordsTotal}
              pageSize={PAGE_SIZE}
              onPageChange={(page) =>
                void loadAdminRecords(page, adminRecordsKeyword)
              }
              t={t}
            />
          </SectionCard>
        </TabsContent>

        <TabsContent value='admin-relations' className='space-y-4'>
          <SectionCard
            title={t('Invite relations')}
            description={t('Search invite relations by user or invitee.')}
            action={
              <div className='flex flex-wrap items-center gap-2'>
                <Input
                  className='w-56'
                  value={adminInviteRelationsKeyword}
                  onChange={(event) =>
                    setAdminInviteRelationsKeyword(event.target.value)
                  }
                  placeholder={t('Search keyword')}
                />
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() =>
                    void loadAdminInviteRelations(
                      1,
                      adminInviteRelationsKeyword
                    )
                  }
                >
                  <RefreshCw className='mr-2 size-4' />
                  {t('Refresh')}
                </Button>
              </div>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('Inviter')}</TableHead>
                  <TableHead>{t('Invitee')}</TableHead>
                  <TableHead>{t('Email')}</TableHead>
                  <TableHead>{t('Created')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loadingAdminInviteRelations ? (
                  <TableRow>
                    <TableCell colSpan={4} className='py-10 text-center'>
                      <Spinner className='mx-auto size-5' />
                    </TableCell>
                  </TableRow>
                ) : adminInviteRelations.length > 0 ? (
                  adminInviteRelations.map((row) => (
                    <TableRow key={`${row.inviter_id}-${row.invitee_id}`}>
                      <TableCell className='font-medium'>
                        {row.inviter_display_name ||
                          row.inviter_username ||
                          `User #${row.inviter_id}`}
                      </TableCell>
                      <TableCell>
                        {row.invitee_display_name ||
                          row.invitee_username ||
                          `User #${row.invitee_id}`}
                      </TableCell>
                      <TableCell>
                        {row.invitee_email
                          ? maskAffiliateEmail(row.invitee_email)
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {formatTimestampToDate(row.created_at)}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={4}>
                      <EmptyState title={t('No relations found')} />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <TablePager
              currentPage={adminInviteRelationsPage}
              total={adminInviteRelationsTotal}
              pageSize={PAGE_SIZE}
              onPageChange={(page) =>
                void loadAdminInviteRelations(page, adminInviteRelationsKeyword)
              }
              t={t}
            />
          </SectionCard>
        </TabsContent>
      </Tabs>
    )
  }, [
    adminInviteRelations,
    adminInviteRelationsKeyword,
    adminInviteRelationsPage,
    adminInviteRelationsTotal,
    adminRecords,
    adminRecordsKeyword,
    adminRecordsPage,
    adminRecordsTotal,
    adminRanking,
    adminRankingKeyword,
    adminRankingPage,
    adminRankingTotal,
    adminSettings,
    adminWithdrawals,
    adminWithdrawalsKeyword,
    adminWithdrawalsPage,
    adminWithdrawalsStatus,
    adminWithdrawalsTotal,
    isAdminUser,
    loadAdminInviteRelations,
    loadAdminRanking,
    loadAdminRecords,
    loadAdminSettings,
    loadAdminWithdrawals,
    loadingAdminInviteRelations,
    loadingAdminRanking,
    loadingAdminRecords,
    loadingAdminWithdrawals,
    saveAdminSettings,
    savingSettings,
    t,
  ])

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Referral Plan')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t('Manage your referral link, earnings, tiers, and withdrawals')}
      </SectionPageLayout.Description>
      <SectionPageLayout.Content>
        <div className='space-y-6 pb-6 [&_[data-slot=badge]]:rounded-[5px]! [&_[data-slot=button]]:rounded-[6px]! [&_[data-slot=card]]:rounded-[8px]! [&_[data-slot=input]]:rounded-[6px]! [&_[data-slot=select-trigger]]:rounded-[6px]! [&_[data-slot=textarea]]:rounded-[6px]!'>
          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              selectAffiliateTab(value as AffiliateTabKey)
            }}
            className='space-y-4'
          >
            <TabsList className='h-auto w-full flex-wrap justify-start gap-0 overflow-x-auto rounded-none border-b border-slate-200 bg-transparent p-0'>
              <TabsTrigger
                value='overview'
                className='rounded-none border-b-2 border-transparent bg-transparent px-4 py-3 shadow-none data-active:border-slate-900 data-active:bg-transparent data-active:text-slate-950'
              >
                {t('Overview & tiers')}
              </TabsTrigger>
              <TabsTrigger
                value='invitees'
                className='rounded-none border-b-2 border-transparent bg-transparent px-4 py-3 shadow-none data-active:border-slate-900 data-active:bg-transparent data-active:text-slate-950'
              >
                {t('Users')}
              </TabsTrigger>
              <TabsTrigger
                value='records'
                className='rounded-none border-b-2 border-transparent bg-transparent px-4 py-3 shadow-none data-active:border-slate-900 data-active:bg-transparent data-active:text-slate-950'
              >
                {t('Earnings')}
              </TabsTrigger>
              <TabsTrigger
                value='withdrawals'
                className='rounded-none border-b-2 border-transparent bg-transparent px-4 py-3 shadow-none data-active:border-slate-900 data-active:bg-transparent data-active:text-slate-950'
              >
                {t('Withdrawals')}
              </TabsTrigger>
              {isAdminUser ? (
                <>
                  <span className='mx-2 hidden h-4 w-px self-center bg-slate-200 md:block' />
                  <TabsTrigger
                    value='settings'
                    className='rounded-none border-b-2 border-transparent bg-transparent px-4 py-3 shadow-none data-active:border-slate-900 data-active:bg-transparent data-active:text-slate-950'
                  >
                    {t('分成与等级设置')}
                    <Badge
                      variant='secondary'
                      className='ml-2 px-1.5 py-0 text-[10px]'
                    >
                      {t('Admin')}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger
                    value='admin-ranking'
                    className='rounded-none border-b-2 border-transparent bg-transparent px-4 py-3 shadow-none data-active:border-slate-900 data-active:bg-transparent data-active:text-slate-950'
                  >
                    {t('推广总榜')}
                    <Badge
                      variant='secondary'
                      className='ml-2 px-1.5 py-0 text-[10px]'
                    >
                      {t('Admin')}
                    </Badge>
                  </TabsTrigger>
                </>
              ) : null}
            </TabsList>

            <TabsContent value='overview' className='space-y-6'>
              <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 md:gap-6'>
                <Card className='highlight-card relative overflow-hidden rounded-[8px] border-0 bg-slate-950 text-white shadow-none'>
                  <CardContent className='flex h-full min-h-[142px] flex-col justify-between p-5 md:p-6'>
                    <AffiliateCashWatermark className='pointer-events-none absolute -top-9 -right-9 size-36 text-white/10' />
                    <div className='relative z-10'>
                      <p className='text-base font-medium text-slate-300'>
                        {t('Available referral earnings')}
                      </p>
                      <div className='mt-2 text-[38px] leading-tight font-bold tracking-tight'>
                        {formatQuota(summary?.aff_quota || 0)}
                      </div>
                    </div>
                    <Button
                      className='relative z-10 mt-5 h-9 w-full rounded-[6px] bg-sky-400 px-4 text-slate-950 shadow-sm hover:bg-sky-300'
                      onClick={() => selectAffiliateTab('withdrawals')}
                    >
                      {t('去提现 / 划转')}
                      <ArrowRight className='ml-2 size-4' />
                    </Button>
                  </CardContent>
                </Card>
                <StatCard
                  icon={<TrendingUp className='size-5' />}
                  label={t('历史累计收益')}
                  value={formatQuota(summary?.aff_history_quota || 0)}
                  hint={t('含首邀及所有历史分成')}
                />
                <StatCard
                  icon={<Users className='size-5' />}
                  label={t('成功邀请人数')}
                  value={summary?.aff_count ?? 0}
                  hint={t('为您持续产生充值分成')}
                />
              </div>
              <Card className='rounded-[8px] border border-slate-200 bg-white shadow-none'>
                <CardContent className='p-5 md:p-6'>
                  <div className='mb-6 flex flex-col items-start justify-between gap-4 md:flex-row md:items-center'>
                    <div>
                      <h3 className='text-lg font-bold text-slate-900'>
                        {t('推广等级体系')}
                      </h3>
                      <p className='mt-1 text-sm text-slate-500'>
                        {t('您当前已累计邀请')}{' '}
                        <span className='font-bold text-slate-800'>
                          {summary?.aff_count ?? 0}
                        </span>{' '}
                        {t('人')}，
                        {nextTier
                          ? `${t('距离下一等级还需')} ${summary?.remaining_invites_for_next_level ?? 0} ${t('人')}`
                          : t('已达到最高档位')}
                      </p>
                    </div>
                    <div className='mt-4 flex w-full items-center gap-3 md:mt-0 md:w-64'>
                      <div className='h-2.5 min-w-0 flex-1 overflow-hidden rounded-[3px] bg-slate-100'>
                        <div
                          className='h-full rounded-[3px] bg-slate-800 transition-[width] duration-300'
                          style={{ width: `${currentTierProgress}%` }}
                        />
                      </div>
                      <span className='w-12 text-right text-xs font-semibold text-slate-500 tabular-nums'>
                        {Math.round(currentTierProgress)}%
                      </span>
                    </div>
                  </div>
                  <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4'>
                    {tierCards.map((tier) => {
                      const active = summary
                        ? tier.level <= summary.current_affiliate_level
                        : tier.level === 1
                      const current =
                        tier.level === summary?.current_affiliate_level
                      let tierClass =
                        'border-slate-200 bg-slate-50/60 opacity-70 hover:opacity-100'
                      let tierStatus: ReactNode = (
                        <Shield className='size-4 text-slate-300' />
                      )
                      if (current) {
                        tierClass = 'border-slate-800 bg-white shadow-sm'
                        tierStatus = (
                          <Badge variant='outline' className='text-[10px]'>
                            {t('当前等级')}
                          </Badge>
                        )
                      } else if (active) {
                        tierClass = 'border-slate-200 bg-white'
                        tierStatus = (
                          <span className='text-[10px] font-medium text-slate-400'>
                            {t('已达成')}
                          </span>
                        )
                      }
                      const tierDescription =
                        tier.level === 1
                          ? t('默认起始等级')
                          : `${t('需邀请满')} ${tier.min_invites} ${t('人')}`
                      return (
                        <div
                          key={tier.level}
                          className={`rounded-[8px] border p-5 transition ${tierClass}`}
                        >
                          <div className='mb-4 flex items-start justify-between gap-2'>
                            <Badge variant={current ? 'default' : 'secondary'}>
                              Lv.{tier.level}
                            </Badge>
                            {tierStatus}
                          </div>
                          <h4 className='mb-1 text-lg font-bold text-slate-800'>
                            {getAffiliateTierName(tier.level, t)}
                          </h4>
                          <p className='mb-5 text-xs text-slate-500'>
                            {tierDescription}
                          </p>
                          <div className='border-t border-slate-100 pt-4'>
                            <div className='flex items-end justify-between gap-2'>
                              <span className='text-sm font-medium text-slate-500'>
                                {t('充值返佣')}
                              </span>
                              <span className='text-xl font-bold text-slate-900'>
                                {formatPercent(tier.percentage)}
                              </span>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </CardContent>
              </Card>

              <Card className='rounded-[8px] border border-slate-200 bg-white shadow-none'>
                <CardHeader className='pb-3'>
                  <CardTitle className='text-lg font-semibold text-slate-900'>
                    {t('获取邀请链接')}
                  </CardTitle>
                  <CardDescription>
                    {t(
                      '将下方链接发送给好友。好友注册将永久绑定为您名下的用户，并产生持续收益。'
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className='flex w-full flex-col gap-3 sm:flex-row'>
                    <Input
                      value={refreshLink || '-'}
                      readOnly
                      className='h-9 min-w-0 flex-1 rounded-md bg-slate-50 font-mono text-slate-600'
                    />
                    <div className='flex gap-2'>
                      <Button
                        onClick={handleCopyLink}
                        disabled={!refreshLink}
                        className='h-9 flex-1 rounded-md px-4 sm:flex-none'
                      >
                        <Copy className='mr-2 size-4' />
                        {t('复制链接')}
                      </Button>
                      {canShowResetCode ? (
                        <Button
                          variant='outline'
                          onClick={() => setResetCodeDialogOpen(true)}
                          className='h-9 flex-1 rounded-md px-4 sm:flex-none'
                        >
                          <RefreshCw className='mr-2 size-4' />
                          {t('Reset invitation code')}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <p className='mt-3 text-xs text-slate-400'>
                    {t('推广码')}: {affiliateCode || '-'}
                    {canShowResetCode ? (
                      <>
                        {' · '}
                        {t('Reset remaining')}: {resetRemaining}/{resetLimit}
                        {resetBonus > 0 ? (
                          <>
                            {' · '}
                            {t('PRO bonus reset chances')}: +{resetBonus}
                          </>
                        ) : null}
                      </>
                    ) : null}
                  </p>
                </CardContent>
              </Card>

              {leaderboardEnabled ? (
                <SectionCard
                  title={t('推广总榜')}
                  description={t('展示当前邀请表现最强的成员。')}
                  action={
                    <Button
                      variant='outline'
                      size='sm'
                      onClick={() => void loadLeaderboard()}
                    >
                      <RefreshCw className='mr-2 size-4' />
                      {t('Refresh')}
                    </Button>
                  }
                >
                  {leaderboard.length > 0 ? (
                    <div className='grid gap-3 md:grid-cols-2 xl:grid-cols-5'>
                      {leaderboard.map((row, index) => (
                        <div
                          key={row.inviter_id}
                          className='rounded-lg border border-slate-200 bg-slate-50 p-4'
                        >
                          <div className='mb-3 flex items-center justify-between'>
                            <Badge variant={index < 3 ? 'default' : 'outline'}>
                              #{index + 1}
                            </Badge>
                            <span className='text-muted-foreground text-xs'>
                              {row.invite_count} {t('邀请人数')}
                            </span>
                          </div>
                          <p className='truncate text-sm font-medium'>
                            {row.inviter_display_name ||
                              row.inviter_username ||
                              `User #${row.inviter_id}`}
                          </p>
                          <p className='text-muted-foreground mt-1 text-xs'>
                            {formatQuota(row.commission_quota)} {t('累计收益')}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState title={t('暂无推广总榜数据')} />
                  )}
                </SectionCard>
              ) : null}
            </TabsContent>

            <TabsContent value='invitees' className='space-y-4'>
              <Card className='overflow-hidden rounded-[8px] border border-slate-200 bg-white py-0 shadow-none'>
                <div className='flex flex-col items-start justify-between gap-4 border-b border-slate-100 bg-white p-4 sm:flex-row sm:items-center md:p-5'>
                  <div>
                    <h3 className='text-base font-semibold text-slate-900'>
                      {t('Invited users')}
                    </h3>
                    <p className='mt-1 text-xs text-slate-500'>
                      {t(
                        'Total invited {{count}} users and they continue generating earnings for you.',
                        { count: inviteesTotal }
                      )}
                    </p>
                  </div>
                  <div className='flex w-full items-center gap-3 sm:w-auto'>
                    <div className='relative min-w-0 flex-1 sm:w-64 sm:flex-none'>
                      <Search className='absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400' />
                      <Input
                        value={inviteesKeyword}
                        onChange={(event) =>
                          setInviteesKeyword(event.target.value)
                        }
                        placeholder={t('Search username or email...')}
                        className='h-8 rounded-[6px] bg-white pl-9 text-sm'
                      />
                    </div>
                    <Button
                      variant='outline'
                      size='sm'
                      className='h-8 rounded-[6px] px-3 text-slate-600'
                      onClick={() => void loadInvitees(inviteesPage)}
                    >
                      <RefreshCw className='size-4 sm:mr-1.5' />
                      <span className='hidden text-xs font-medium sm:inline'>
                        {t('刷新')}
                      </span>
                    </Button>
                  </div>
                </div>
                <Table className='min-w-[800px] table-fixed'>
                  <TableHeader>
                    <TableRow>
                      <TableHead className='w-[25%] px-4'>
                        {t('User')}
                      </TableHead>
                      <TableHead className='w-[20%] px-4'>
                        {t('Registered at')}
                      </TableHead>
                      <TableHead className='w-[32%] px-4 pr-10 text-right'>
                        {t('Contribution earnings')}
                      </TableHead>
                      <TableHead className='w-[15%] px-4 text-center'>
                        {t('Status')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className='[&>tr]:h-[64px]'>
                    {loadingInvitees ? (
                      <TableRow>
                        <TableCell colSpan={4} className='py-10 text-center'>
                          <Spinner className='mx-auto size-5' />
                        </TableCell>
                      </TableRow>
                    ) : visibleInvitees.length > 0 ? (
                      visibleInvitees.map((row, index) => {
                        const dateParts = getAffiliateDateParts(row.created_at)
                        const contribution =
                          inviteeCommissionByUser.get(row.invitee_id) ?? 0
                        const active = row.invitee_status === 1
                        const displayName =
                          row.invitee_display_name || row.invitee_username
                        const avatarLabel =
                          displayName?.trim().charAt(0).toUpperCase() || 'U'
                        const avatarClass =
                          index % 3 === 0
                            ? 'border-blue-100 bg-blue-50 text-blue-600'
                            : index % 3 === 1
                              ? 'border-amber-100 bg-amber-50 text-amber-600'
                              : 'border-fuchsia-100 bg-fuchsia-50 text-fuchsia-600'
                        return (
                          <TableRow key={`${row.invitee_id}-${row.created_at}`}>
                            <TableCell className='px-4'>
                              <div className='flex items-center gap-3'>
                                <div
                                  className={`flex size-9 shrink-0 items-center justify-center rounded-[6px] border text-sm font-bold ${avatarClass}`}
                                >
                                  {avatarLabel}
                                </div>
                                <div className='min-w-0'>
                                  <div className='truncate text-sm font-medium text-slate-900'>
                                    {maskAffiliateUsername(displayName)}
                                  </div>
                                  <div className='mt-0.5 truncate text-xs text-slate-400'>
                                    {row.invitee_email
                                      ? maskAffiliateEmail(row.invitee_email)
                                      : '-'}
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className='px-4'>
                              <div className='text-sm text-slate-700'>
                                {dateParts.date}
                              </div>
                              <div className='mt-0.5 text-xs text-slate-400'>
                                {dateParts.time}
                              </div>
                            </TableCell>
                            <TableCell className='px-4 pr-10 text-right'>
                              <div className='text-sm font-medium text-slate-900'>
                                {formatQuota(contribution)}
                              </div>
                              <div className='mt-0.5 text-xs text-slate-400'>
                                {contribution > 0
                                  ? t('Settled records are shown in earnings')
                                  : t('No commission yet')}
                              </div>
                            </TableCell>
                            <TableCell className='px-4 text-center'>
                              <Badge
                                variant={active ? 'default' : 'outline'}
                                className='gap-1.5 rounded-[5px] px-2.5 py-1'
                              >
                                <span
                                  className={`size-1.5 rounded-full ${active ? 'bg-current' : 'bg-slate-400'}`}
                                />
                                {t(active ? 'Normal' : 'Cancelled')}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        )
                      })
                    ) : (
                      <TableRow>
                        <TableCell colSpan={4}>
                          <EmptyState title={t('暂无邀请用户')} />
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <div className='border-t border-slate-100 bg-slate-50/50 p-4'>
                  <TablePager
                    currentPage={inviteesPage}
                    total={inviteesTotal}
                    pageSize={PAGE_SIZE}
                    onPageChange={(page) => void loadInvitees(page)}
                    t={t}
                  />
                </div>
              </Card>
            </TabsContent>

            <TabsContent value='records' className='space-y-4'>
              <Card className='overflow-hidden rounded-[8px] border border-slate-200 bg-white py-0 shadow-none'>
                <div className='flex flex-col items-start justify-between gap-4 border-b border-slate-100 bg-white p-4 sm:flex-row sm:items-center md:p-5'>
                  <div>
                    <h3 className='text-base font-semibold text-slate-900'>
                      {t('Earnings details')}
                    </h3>
                    <p className='mt-1 text-xs text-slate-500'>
                      {t(
                        'View downstream top-up rebates and affiliate income records.'
                      )}
                    </p>
                  </div>
                  <div className='flex w-full flex-wrap items-center gap-3 sm:w-auto'>
                    <div className='flex items-center rounded-[6px] border border-slate-200 bg-slate-50 p-1'>
                      <Button
                        type='button'
                        variant='outline'
                        size='xs'
                        className='h-6 rounded-[4px] border-slate-200 bg-white px-3 shadow-sm'
                      >
                        {t('All')}
                      </Button>
                      <Button
                        type='button'
                        variant='ghost'
                        size='xs'
                        className='h-6 rounded-[4px] px-3 text-slate-500'
                      >
                        {t('This month')}
                      </Button>
                      <Button
                        type='button'
                        variant='ghost'
                        size='xs'
                        className='h-6 rounded-[4px] px-3 text-slate-500'
                      >
                        {t('Last month')}
                      </Button>
                    </div>
                    <Button
                      variant='outline'
                      size='sm'
                      className='h-8 rounded-[6px] px-3'
                      onClick={() => void loadRecords(recordsPage)}
                    >
                      <RefreshCw className='size-4 sm:mr-1.5' />
                      <span className='hidden text-xs font-medium sm:inline'>
                        {t('刷新')}
                      </span>
                    </Button>
                  </div>
                </div>
                <div className='grid grid-cols-2 divide-x divide-slate-100 border-b border-slate-100 bg-slate-50/50 md:grid-cols-4'>
                  <div className='p-4 text-center'>
                    <div className='mb-1 text-xs text-slate-500'>
                      {t('Today earnings')}
                    </div>
                    <div className='text-lg font-bold text-slate-800'>
                      {formatQuota(recordsStats.today)}
                    </div>
                  </div>
                  <div className='p-4 text-center'>
                    <div className='mb-1 text-xs text-slate-500'>
                      {t('Monthly earnings')}
                    </div>
                    <div className='text-lg font-bold text-slate-800'>
                      {formatQuota(recordsStats.month)}
                    </div>
                  </div>
                  <div className='hidden p-4 text-center md:block'>
                    <div className='mb-1 text-xs text-slate-500'>
                      {t('Total earnings')}
                    </div>
                    <div className='text-lg font-bold text-slate-800'>
                      {formatQuota(summary?.aff_history_quota || 0)}
                    </div>
                  </div>
                  <div className='hidden p-4 text-center md:block'>
                    <div className='mb-1 text-xs text-slate-500'>
                      {t('Monthly records')}
                    </div>
                    <div className='text-lg font-bold text-slate-800'>
                      {recordsStats.monthRecords}{' '}
                      <span className='text-xs font-normal text-slate-400'>
                        {t('Records')}
                      </span>
                    </div>
                  </div>
                </div>
                <Table className='min-w-[800px] table-fixed'>
                  <TableHeader>
                    <TableRow>
                      <TableHead className='w-[20%] px-4'>
                        {t('Record time')}
                      </TableHead>
                      <TableHead className='w-[25%] px-4'>
                        {t('Related user')}
                      </TableHead>
                      <TableHead className='w-[30%] px-4'>
                        {t('Order / description')}
                      </TableHead>
                      <TableHead className='w-[10%] px-4 pr-8 text-right'>
                        {t('Commission rate')}
                      </TableHead>
                      <TableHead className='w-[15%] px-4 text-right'>
                        {t('Earned commission')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className='[&>tr]:h-[64px]'>
                    {loadingRecords ? (
                      <TableRow>
                        <TableCell colSpan={5} className='py-10 text-center'>
                          <Spinner className='mx-auto size-5' />
                        </TableCell>
                      </TableRow>
                    ) : records.length > 0 ? (
                      records.map((row) => {
                        const dateParts = getAffiliateDateParts(row.created_at)
                        const maskedUser = maskedInviteeByUserId.get(
                          row.user_id
                        )
                        return (
                          <TableRow key={row.id}>
                            <TableCell className='px-4'>
                              <div className='text-sm text-slate-700'>
                                {dateParts.date}
                              </div>
                              <div className='mt-0.5 text-xs text-slate-400'>
                                {dateParts.time}
                              </div>
                            </TableCell>
                            <TableCell className='px-4'>
                              <div className='text-sm font-medium text-slate-900'>
                                {maskedUser?.primary || '-'}
                              </div>
                              {maskedUser?.secondary ? (
                                <div className='mt-0.5 text-xs text-slate-400'>
                                  {maskedUser.secondary}
                                </div>
                              ) : null}
                            </TableCell>
                            <TableCell className='px-4'>
                              <div className='mb-1 inline-block rounded-[4px] bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600'>
                                {maskAffiliateOrderNo(row.trade_no)}
                              </div>
                            </TableCell>
                            <TableCell className='px-4 pr-8 text-right text-sm text-slate-500'>
                              {formatPercent(
                                row.commission_percentage_snapshot
                              )}
                            </TableCell>
                            <TableCell className='px-4 text-right'>
                              <div className='text-base font-bold text-emerald-600'>
                                + {formatQuota(row.commission_quota)}
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })
                    ) : (
                      <TableRow>
                        <TableCell colSpan={5}>
                          <EmptyState title={t('暂无收益记录')} />
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <div className='border-t border-slate-100 bg-slate-50/50 p-4'>
                  <TablePager
                    currentPage={recordsPage}
                    total={recordsTotal}
                    pageSize={PAGE_SIZE}
                    onPageChange={(page) => void loadRecords(page)}
                    t={t}
                  />
                </div>
              </Card>
            </TabsContent>

            <TabsContent value='withdrawals' className='space-y-4'>
              <div className='grid gap-6 lg:grid-cols-[minmax(360px,430px)_minmax(0,1fr)]'>
                <Card className='h-fit overflow-hidden rounded-[8px] border border-slate-200 bg-white py-0 shadow-none'>
                  <div className='relative overflow-hidden bg-slate-950 p-6 text-white'>
                    <AffiliateCashWatermark className='pointer-events-none absolute -top-9 -right-9 size-36 text-white/10' />
                    <div className='relative z-10'>
                      <p className='mb-1 text-sm text-slate-300'>
                        {t('Available referral earnings')}
                      </p>
                      <div className='text-3xl font-bold tracking-tight'>
                        {formatQuota(summary?.aff_quota || 0)}
                      </div>
                      <div className='mt-4 grid grid-cols-2 gap-4 border-t border-slate-800 pt-4'>
                        <div>
                          <p className='mb-1 text-xs text-slate-400'>
                            {t('历史累计收益')}
                          </p>
                          <p className='text-sm font-medium'>
                            {formatQuota(summary?.aff_history_quota || 0)}
                          </p>
                        </div>
                        <div>
                          <p className='mb-1 text-xs text-slate-400'>
                            {t('Processing withdrawals')}
                          </p>
                          <p className='text-sm font-medium'>
                            {formatQuota(
                              summary?.affiliate_withdrawing_quota || 0
                            )}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                  <CardContent className='p-6'>
                    <h3 className='mb-4 flex items-center gap-2 text-base font-medium text-slate-900'>
                      <AffiliateCashIcon className='size-5 text-slate-400' />
                      {t('申请提现')}
                    </h3>
                    <div className='space-y-4'>
                      <div className='space-y-2'>
                        <Label>{t('提现方式')}</Label>
                        <Select
                          value={withdrawForm.account_type || 'balance'}
                          onValueChange={(value) =>
                            setWithdrawForm((prev) => ({
                              ...prev,
                              account_type: value ?? prev.account_type,
                            }))
                          }
                          disabled={!canWithdraw}
                        >
                          <SelectTrigger className='w-full'>
                            <SelectValue placeholder={t('选择提现方式')}>
                              {withdrawForm.account_type === 'balance'
                                ? `${t('划转到余额')}（${t('免手续费')}）`
                                : getAffiliateAccountTypeLabel(
                                    withdrawForm.account_type,
                                    t
                                  )}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {balanceWithdrawEnabled ? (
                              <SelectItem value='balance'>
                                {t('划转到余额')}（{t('免手续费')}）
                              </SelectItem>
                            ) : null}
                            {alipayWithdrawEnabled ? (
                              <SelectItem value='alipay'>Alipay</SelectItem>
                            ) : null}
                            {usdtWithdrawEnabled ? (
                              <SelectItem value='usdt'>USDT</SelectItem>
                            ) : null}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className='space-y-2'>
                        <Label>{t('提现金额')}</Label>
                        <Input
                          type='number'
                          min={0}
                          value={withdrawForm.amount || ''}
                          onChange={(event) =>
                            setWithdrawForm((prev) => ({
                              ...prev,
                              amount: Number(event.target.value || 0),
                            }))
                          }
                          placeholder={`${t('最低提现额度')} ${formatQuota(summary?.affiliate_min_withdraw_quota || 0)}`}
                          disabled={!canWithdraw}
                        />
                        <div className='flex items-center justify-between text-xs text-slate-400'>
                          <span>
                            {t('Available referral earnings')}:{' '}
                            {formatQuota(summary?.aff_quota || 0)}
                          </span>
                          <button
                            type='button'
                            className='font-medium text-slate-800 hover:underline'
                            onClick={() =>
                              setWithdrawForm((prev) => ({
                                ...prev,
                                amount: quotaToBillingAmount(
                                  summary?.aff_quota || 0
                                ),
                              }))
                            }
                          >
                            {t('全部提现')}
                          </button>
                        </div>
                      </div>
                      {withdrawForm.account_type !== 'balance' ? (
                        <div className='space-y-3'>
                          <div className='space-y-2'>
                            <Label>{t('Account / wallet')}</Label>
                            <Input
                              value={withdrawForm.account_no}
                              onChange={(event) =>
                                setWithdrawForm((prev) => ({
                                  ...prev,
                                  account_no: event.target.value,
                                }))
                              }
                              placeholder={t(
                                'Account number or wallet address'
                              )}
                              disabled={!canWithdraw}
                            />
                          </div>
                          {withdrawForm.account_type === 'alipay' ? (
                            <div className='space-y-2'>
                              <Label>{t('Account name')}</Label>
                              <Input
                                value={withdrawForm.account_name}
                                onChange={(event) =>
                                  setWithdrawForm((prev) => ({
                                    ...prev,
                                    account_name: event.target.value,
                                  }))
                                }
                                placeholder={t('Account holder name')}
                                disabled={!canWithdraw}
                              />
                            </div>
                          ) : null}
                          {withdrawForm.account_type === 'usdt' ? (
                            <p className='rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900'>
                              {t(
                                'Use BSC (BEP20) only. Check the wallet address and network twice before submitting. Blockchain transfers are irreversible.'
                              )}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                      <div className='space-y-2'>
                        <Label>{t('Note')}</Label>
                        <Textarea
                          value={withdrawForm.note}
                          onChange={(event) =>
                            setWithdrawForm((prev) => ({
                              ...prev,
                              note: event.target.value,
                            }))
                          }
                          placeholder={t('Optional note')}
                          disabled={!canWithdraw}
                        />
                      </div>
                      <div className='grid gap-2 sm:grid-cols-2'>
                        <Button
                          onClick={() => void submitWithdrawal()}
                          disabled={!canWithdraw || submittingWithdrawal}
                          className='w-full rounded-[6px]'
                        >
                          {submittingWithdrawal ? (
                            <Spinner className='mr-2 size-4' />
                          ) : (
                            <AffiliateCashIcon className='mr-2 size-4' />
                          )}
                          {t('确认申请')}
                        </Button>
                        <Button
                          variant='outline'
                          className='w-full rounded-[6px]'
                          onClick={() => setTransferDialogOpen(true)}
                          disabled={!canTransfer || !summary?.aff_quota}
                        >
                          {t('划转到余额')}
                        </Button>
                      </div>
                      <div className='text-muted-foreground space-y-1 text-xs'>
                        <p>
                          {t('最低提现额度')}:{' '}
                          {formatQuota(
                            summary?.affiliate_min_withdraw_quota || 0
                          )}
                        </p>
                        {summary?.affiliate_withdraw_notice ? (
                          <p className='border-t border-slate-100 pt-2 whitespace-pre-wrap'>
                            {summary.affiliate_withdraw_notice}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className='h-fit overflow-hidden rounded-[8px] border border-slate-200 bg-white py-0 shadow-none'>
                  <div className='flex items-center justify-between border-b border-slate-100 bg-white p-4 md:p-5'>
                    <div className='min-w-0'>
                      <h3 className='text-base font-medium whitespace-nowrap text-slate-900'>
                        {t('Withdrawal details')}
                      </h3>
                      <p className='mt-1 text-xs text-slate-500'>
                        {t('Current applications and review results.')}
                      </p>
                    </div>
                    <Button
                      variant='ghost'
                      size='icon-sm'
                      className='rounded-[6px] text-slate-400 hover:text-slate-700'
                      onClick={() => void loadWithdrawals(withdrawalsPage)}
                    >
                      <RefreshCw className='size-4' />
                    </Button>
                  </div>
                  <CardContent className='p-0'>
                    <div className='space-y-3 p-4 md:hidden'>
                      {loadingWithdrawals ? (
                        <div className='rounded-[8px] border py-10 text-center'>
                          <Spinner className='mx-auto size-5' />
                        </div>
                      ) : withdrawals.length > 0 ? (
                        withdrawals.map((row) => (
                          <div
                            key={row.id}
                            className='rounded-[8px] border p-3'
                          >
                            <div className='flex items-start justify-between gap-3'>
                              <div>
                                <div className='text-muted-foreground text-xs'>
                                  {t('Method')}
                                </div>
                                <div className='mt-1 font-medium'>
                                  {getAffiliateAccountTypeLabel(
                                    row.account_type,
                                    t
                                  )}
                                </div>
                              </div>
                              <Badge
                                variant={
                                  row.status === 'rejected'
                                    ? 'destructive'
                                    : row.status === 'paid'
                                      ? 'default'
                                      : 'outline'
                                }
                              >
                                {getAffiliateWithdrawalStatusLabel(
                                  row.status,
                                  t
                                )}
                              </Badge>
                            </div>
                            <div className='mt-3 flex items-end justify-between gap-3 border-t pt-3'>
                              <div>
                                <div className='text-muted-foreground text-xs'>
                                  {t('Created')}
                                </div>
                                <div className='mt-1 text-sm'>
                                  {formatTimestampToDate(row.created_at)}
                                </div>
                              </div>
                              <div className='text-right'>
                                <div className='text-muted-foreground text-xs'>
                                  {t('Amount')}
                                </div>
                                <div className='mt-1 text-base font-semibold'>
                                  {formatQuota(row.amount)}
                                </div>
                              </div>
                            </div>
                            {row.status === 'rejected' ? (
                              <p className='bg-destructive/10 text-destructive mt-3 rounded-md p-2 text-xs leading-5 break-words whitespace-pre-wrap'>
                                <span className='font-medium'>
                                  {t('Rejection reason')}:
                                </span>{' '}
                                {row.review_note?.trim() ||
                                  t('No rejection reason provided')}
                              </p>
                            ) : row.review_note?.trim() ? (
                              <p className='bg-muted text-muted-foreground mt-3 rounded-md p-2 text-xs leading-5 break-words whitespace-pre-wrap'>
                                <span className='font-medium'>
                                  {t('Review note')}:
                                </span>{' '}
                                {row.review_note.trim()}
                              </p>
                            ) : null}
                          </div>
                        ))
                      ) : (
                        <div className='rounded-[8px] border'>
                          <EmptyState title={t('No withdrawals yet')} />
                        </div>
                      )}
                    </div>
                    <div className='hidden overflow-x-auto md:block'>
                      <Table className='min-w-[980px] table-fixed'>
                        <colgroup>
                          <col style={{ width: '18%' }} />
                          <col style={{ width: '28%' }} />
                          <col style={{ width: '16%' }} />
                          <col style={{ width: '14%' }} />
                          <col style={{ width: '24%' }} />
                        </colgroup>
                        <TableHeader>
                          <TableRow>
                            <TableHead className='w-[18%] px-4 whitespace-nowrap'>
                              {t('Application time')}
                            </TableHead>
                            <TableHead className='w-[28%] px-4 whitespace-nowrap'>
                              {t('Withdrawal method / account')}
                            </TableHead>
                            <TableHead className='w-[16%] px-4 text-right whitespace-nowrap'>
                              <div className='w-full text-right'>
                                {t('Withdrawal amount')}
                              </div>
                            </TableHead>
                            <TableHead className='w-[14%] px-4 text-center whitespace-nowrap'>
                              <div className='w-full text-center'>
                                {t('Status')}
                              </div>
                            </TableHead>
                            <TableHead className='w-[24%] px-4 text-left whitespace-nowrap'>
                              {t('Result')}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {loadingWithdrawals ? (
                            <TableRow>
                              <TableCell
                                colSpan={5}
                                className='py-10 text-center'
                              >
                                <Spinner className='mx-auto size-5' />
                              </TableCell>
                            </TableRow>
                          ) : withdrawals.length > 0 ? (
                            withdrawals.map((row) => (
                              <TableRow key={row.id}>
                                <TableCell className='w-[18%] px-4'>
                                  <div className='text-sm font-medium text-slate-700'>
                                    {getAffiliateDateParts(row.created_at).date}
                                  </div>
                                  <div className='mt-0.5 text-xs text-slate-400'>
                                    {getAffiliateDateParts(row.created_at).time}
                                  </div>
                                </TableCell>
                                <TableCell className='w-[28%] px-4'>
                                  <div className='flex items-center gap-2'>
                                    <div className='flex size-6 shrink-0 items-center justify-center rounded-[4px] bg-slate-100 text-slate-500'>
                                      <AffiliateCashIcon className='size-3.5' />
                                    </div>
                                    <div className='min-w-0'>
                                      <div className='truncate text-sm font-medium text-slate-800'>
                                        {getAffiliateAccountTypeLabel(
                                          row.account_type,
                                          t
                                        )}
                                      </div>
                                      <div className='truncate text-xs text-slate-400'>
                                        {row.account_type === 'balance'
                                          ? t('Balance withdrawal request')
                                          : row.account_no || '-'}
                                      </div>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell className='w-[16%] px-4 text-right'>
                                  <div className='w-full text-right text-sm font-bold text-slate-800'>
                                    {formatQuota(row.amount)}
                                  </div>
                                </TableCell>
                                <TableCell className='w-[14%] px-4 text-center align-middle'>
                                  <Badge
                                    className='rounded-[5px]'
                                    variant={
                                      row.status === 'rejected'
                                        ? 'destructive'
                                        : row.status === 'paid'
                                          ? 'default'
                                          : 'outline'
                                    }
                                  >
                                    {getAffiliateWithdrawalStatusLabel(
                                      row.status,
                                      t
                                    )}
                                  </Badge>
                                </TableCell>
                                <TableCell className='w-[24%] px-4 text-left align-middle'>
                                  {row.status === 'rejected' ? (
                                    <p className='text-destructive text-xs leading-5 break-words whitespace-pre-wrap'>
                                      <span className='font-medium'>
                                        {t('Rejection reason')}:
                                      </span>{' '}
                                      {row.review_note?.trim() ||
                                        t('No rejection reason provided')}
                                    </p>
                                  ) : row.review_note?.trim() ? (
                                    <p className='text-muted-foreground text-xs leading-5 break-words whitespace-pre-wrap'>
                                      <span className='font-medium'>
                                        {t('Review note')}:
                                      </span>{' '}
                                      {row.review_note.trim()}
                                    </p>
                                  ) : (
                                    <span className='text-muted-foreground text-sm'>
                                      -
                                    </span>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))
                          ) : (
                            <TableRow>
                              <TableCell colSpan={5}>
                                <EmptyState title={t('No withdrawals yet')} />
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </div>
                    <div className='border-t border-slate-100 bg-slate-50/50 p-4'>
                      <TablePager
                        currentPage={withdrawalsPage}
                        total={withdrawalsTotal}
                        pageSize={PAGE_SIZE}
                        onPageChange={(page) => void loadWithdrawals(page)}
                        t={t}
                      />
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value='admin-ranking' className='space-y-4'>
              <SectionCard
                title={t('推广总榜')}
                description={t('展示所有用户的推广邀请与累计收益排名。')}
                action={
                  <div className='flex flex-wrap items-center gap-2'>
                    <Input
                      className='w-56'
                      value={adminRankingKeyword}
                      onChange={(event) =>
                        setAdminRankingKeyword(event.target.value)
                      }
                      placeholder={t('Search user')}
                    />
                    <Button
                      variant='outline'
                      size='sm'
                      onClick={() =>
                        void loadAdminRanking(1, adminRankingKeyword)
                      }
                    >
                      <RefreshCw className='mr-2 size-4' />
                      {t('刷新')}
                    </Button>
                  </div>
                }
              >
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('Rank')}</TableHead>
                      <TableHead>{t('User')}</TableHead>
                      <TableHead>{t('Referral rules')}</TableHead>
                      <TableHead>{t('Invites')}</TableHead>
                      <TableHead className='text-right'>
                        {t('Historical earnings')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loadingAdminRanking ? (
                      <TableRow>
                        <TableCell colSpan={5} className='py-10 text-center'>
                          <Spinner className='mx-auto size-5' />
                        </TableCell>
                      </TableRow>
                    ) : adminRanking.length > 0 ? (
                      adminRanking.map((row) => (
                        <TableRow key={row.user_id}>
                          <TableCell className='font-semibold'>
                            #{row.rank}
                          </TableCell>
                          <TableCell className='font-medium'>
                            <div>
                              {row.display_name ||
                                row.username ||
                                `User #${row.user_id}`}
                            </div>
                            <div className='text-xs font-normal text-slate-400'>
                              ID: {row.user_id}
                            </div>
                          </TableCell>
                          <TableCell>10% / 5%</TableCell>
                          <TableCell>{row.invite_count}</TableCell>
                          <TableCell className='text-right'>
                            {formatQuota(row.aff_history_quota)}
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={5}>
                          <EmptyState
                            title={t('No ranking data')}
                            description={t(
                              'Try another keyword or refresh later.'
                            )}
                          />
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <TablePager
                  currentPage={adminRankingPage}
                  total={adminRankingTotal}
                  pageSize={PAGE_SIZE}
                  onPageChange={(page) =>
                    void loadAdminRanking(page, adminRankingKeyword)
                  }
                  t={t}
                />
              </SectionCard>
            </TabsContent>

            <TabsContent value='settings' className='space-y-4'>
              {isAdminUser ? (
                adminPanel
              ) : (
                <SectionCard
                  title={t('Affiliate Settings')}
                  description={t(
                    'This section is visible to administrators only.'
                  )}
                >
                  <EmptyState
                    title={t('No admin permission')}
                    description={t(
                      'The affiliate control panel is hidden for regular users.'
                    )}
                  />
                </SectionCard>
              )}
            </TabsContent>
          </Tabs>
        </div>

        <Dialog
          open={resetCodeDialogOpen}
          onOpenChange={setResetCodeDialogOpen}
        >
          <DialogContent className='sm:max-w-md'>
            <DialogHeader>
              <DialogTitle>{t('Reset invitation code')}</DialogTitle>
              <DialogDescription>
                {t('Reset invitation code confirmation')}
              </DialogDescription>
            </DialogHeader>
            <div className='text-muted-foreground rounded-[6px] border bg-slate-50 p-3 text-sm'>
              <div>
                {t('Reset remaining')}: {resetRemaining}/{resetLimit}
              </div>
              {resetBonus > 0 ? (
                <div className='mt-1 text-amber-700'>
                  {t('PRO bonus reset chances')}: +{resetBonus}
                </div>
              ) : null}
            </div>
            <DialogFooter>
              <Button
                variant='outline'
                onClick={() => setResetCodeDialogOpen(false)}
              >
                {t('Cancel')}
              </Button>
              <Button
                onClick={() => void handleResetCode()}
                disabled={resetRemaining <= 0}
              >
                {t('Confirm reset')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen}>
          <DialogContent className='sm:max-w-lg'>
            <DialogHeader>
              <DialogTitle>{t('Transfer to balance')}</DialogTitle>
              <DialogDescription>
                {t('Move affiliate quota into your wallet balance.')}
              </DialogDescription>
            </DialogHeader>
            <div className='space-y-4 py-2'>
              <div className='space-y-2'>
                <Label>{t('Transfer amount')}</Label>
                <Input
                  type='number'
                  min={0}
                  value={transferAmount}
                  onChange={(event) =>
                    setTransferAmount(Number(event.target.value || 0))
                  }
                />
              </div>
              <p className='text-muted-foreground text-xs'>
                {t('Available')}: {formatQuota(summary?.aff_quota || 0)}
              </p>
            </div>
            <DialogFooter>
              <Button
                variant='outline'
                onClick={() => setTransferDialogOpen(false)}
              >
                {t('Cancel')}
              </Button>
              <Button
                onClick={() => void submitTransfer()}
                disabled={submittingTransfer}
              >
                {submittingTransfer ? (
                  <Spinner className='mr-2 size-4' />
                ) : null}
                {t('Confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={reviewWithdrawalId != null}
          onOpenChange={(open) => {
            if (!open) {
              setReviewWithdrawalId(null)
              setReviewWithdrawalNote('')
            }
          }}
        >
          <DialogContent className='sm:max-w-lg'>
            <DialogHeader>
              <DialogTitle>{t('Review withdrawal')}</DialogTitle>
              <DialogDescription>
                {t('Choose the final state and submit a review note.')}
              </DialogDescription>
            </DialogHeader>
            <div className='space-y-4 py-2'>
              <div className='space-y-2'>
                <Label>{t('状态')}</Label>
                <Select
                  value={reviewWithdrawalStatus}
                  onValueChange={(value) =>
                    setReviewWithdrawalStatus(
                      value as 'approved' | 'rejected' | 'paid'
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('Select status')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value='approved'>{t('Approved')}</SelectItem>
                    <SelectItem value='rejected'>{t('Rejected')}</SelectItem>
                    <SelectItem value='paid'>{t('Paid')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className='space-y-2'>
                <Label>{t('Review note')}</Label>
                <Textarea
                  value={reviewWithdrawalNote}
                  onChange={(event) =>
                    setReviewWithdrawalNote(event.target.value)
                  }
                  placeholder={t('Optional review note')}
                />
                {reviewWithdrawalStatus === 'rejected' ? (
                  <p className='text-destructive text-xs'>
                    {t('A rejection reason is required.')}
                  </p>
                ) : null}
              </div>
            </div>
            <DialogFooter>
              <Button
                variant='outline'
                onClick={() => setReviewWithdrawalId(null)}
              >
                {t('Cancel')}
              </Button>
              <Button
                onClick={() =>
                  reviewWithdrawalId != null
                    ? void reviewWithdrawal(
                        reviewWithdrawalId,
                        reviewWithdrawalStatus
                      )
                    : undefined
                }
                disabled={
                  reviewWithdrawalStatus === 'rejected' &&
                  reviewWithdrawalNote.trim() === ''
                }
              >
                {t('Submit')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

export function AffiliatePage(props: AffiliatePageProps = {}) {
  if (props.initialTab === 'settings' || props.initialTab === 'admin-ranking') {
    return <AffiliateManagementPage {...props} />
  }
  return (
    <AffiliateDashboard
      initialTab={props.initialTab}
      basePath={props.basePath ?? '/affiliate'}
    />
  )
}

export default AffiliatePage
