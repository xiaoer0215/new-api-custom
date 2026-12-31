import { useNavigate } from '@tanstack/react-router'
import {
  ArrowRight,
  Copy,
  Download,
  Gift,
  Link2,
  QrCode,
  RefreshCw,
  Repeat2,
  Search,
  Settings2,
  Users,
  Wallet,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Main } from '@/components/layout/components/main'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toIntlLocale } from '@/i18n/languages'
import { getSelf } from '@/lib/api'
import {
  formatBillingCurrencyFromQuota,
  parseBillingAmountToQuota,
  quotaToBillingAmount,
} from '@/lib/currency'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  createAffiliateWithdrawal,
  getAffiliateInvitees,
  getAffiliateLeaderboard,
  getAffiliateRecords,
  getAffiliateSummary,
  getAffiliateWithdrawals,
  resetAffiliateCode,
  transferAffiliateQuota,
} from '../wallet/api'
import {
  generateAffiliateLink,
  getAffiliateAccountTypeLabel,
} from '../wallet/lib/affiliate'
import type {
  AffiliateInvitee,
  AffiliateLeaderboardItem,
  AffiliateRecord,
  AffiliateSummary,
  AffiliateWithdrawal,
} from '../wallet/types'
import { AffiliateCampaigns } from './affiliate-campaigns'
import { AffiliateRules } from './affiliate-rules'
import type { AffiliateTabKey } from './index'
import { AFFILIATE_CONTENT_FRAME_CLASS } from './layout'
import { WithdrawalAmount } from './withdrawal-amount'
import { formatWithdrawalAmount } from './withdrawal-money'

import './affiliate.css'

type View = 'records' | 'withdrawals' | 'invitees' | 'overview' | 'leaderboard'
type Modal = 'qr' | 'rules' | 'reset' | 'transfer' | 'withdraw' | null
const pageSize = 10
const viewPaths: Record<View, string> = {
  records: 'earnings',
  withdrawals: 'withdrawals',
  invitees: 'users',
  overview: 'activity',
  leaderboard: 'leaders',
}
const viewKeys = {
  records: 'Earnings details',
  withdrawals: 'Withdrawals',
  invitees: 'Invited users',
  overview: 'Earnings trend',
  leaderboard: 'Leaderboard',
} as const
const statusKeys = {
  pending: 'Pending',
  approved: 'Approved',
  paid: 'Completed',
  partial: 'Partial success',
  rejected: 'Rejected',
} as const
const commissionStatus = {
  frozen: { label: 'Held earnings', style: 'pending' },
  reversed: { label: 'Reversed commission', style: 'rejected' },
  available: { label: 'Settled', style: 'paid' },
} as const
const kindKeys = {
  first: 'First recharge commission',
  repeat: 'Repeat recharge commission',
  legacy: 'Recharge commission',
} as const

export function AffiliateDashboard(props: {
  initialTab?: AffiliateTabKey
  basePath: string
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.auth.user)
  // Currency settings can be loaded after this route mounts.
  useSystemConfigStore((state) => state.config)
  const isAdmin = (user?.role ?? 0) >= ROLE.ADMIN
  const [summary, setSummary] = useState<AffiliateSummary | null>(null)
  const [summaryError, setSummaryError] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [monthReference, setMonthReference] = useState(() => Date.now())
  let view: View = 'records'
  if (props.initialTab === 'activity') view = 'overview'
  if (
    props.initialTab === 'leaders' &&
    summary?.affiliate_leaderboard_enabled
  ) {
    view = 'leaderboard'
  }
  if (props.initialTab === 'invitees' || props.initialTab === 'withdrawals') {
    view = props.initialTab
  }
  const [records, setRecords] = useState<AffiliateRecord[]>([])
  const [invitees, setInvitees] = useState<AffiliateInvitee[]>([])
  const [withdrawals, setWithdrawals] = useState<AffiliateWithdrawal[]>([])
  const [ranking, setRanking] = useState<AffiliateLeaderboardItem[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [listError, setListError] = useState(false)
  const [month, setMonth] = useState('')
  const [kind, setKind] = useState('')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [days, setDays] = useState(30)
  const [chartFocus, setChartFocus] = useState<{
    date: string
    quota: number
  } | null>(null)
  const [modal, setModal] = useState<Modal>(null)
  const [detail, setDetail] = useState<
    AffiliateRecord | AffiliateWithdrawal | null
  >(null)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('')
  const [account, setAccount] = useState('')
  const [accountName, setAccountName] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const money = (quota: number) =>
    formatBillingCurrencyFromQuota(quota, { digitsLarge: 2, digitsSmall: 2 })
  const date = (timestamp: number) =>
    new Date(timestamp * 1000).toLocaleString(toIntlLocale(i18n.language))
  const link = summary?.aff_code ? generateAffiliateLink(summary.aff_code) : ''
  const methods: Array<{ value: string; label: string }> = []
  if (summary?.affiliate_withdraw_balance_enabled) {
    methods.push({ value: 'balance', label: t('Balance') })
  }
  if (summary?.affiliate_withdraw_alipay_enabled) {
    methods.push({ value: 'Alipay', label: t('Alipay') })
  }
  if (summary?.affiliate_withdraw_usdt_enabled) {
    methods.push({ value: 'usdt', label: 'USDT · BSC (BEP20)' })
  }

  const [previousView, setPreviousView] = useState(view)
  if (previousView !== view) {
    setPreviousView(view)
    setPage(1)
  }

  useEffect(() => {
    if (view !== 'withdrawals') return
    const refreshWithdrawals = () => {
      if (document.visibilityState === 'visible') {
        setRefresh((value) => value + 1)
      }
    }
    document.addEventListener('visibilitychange', refreshWithdrawals)
    return () =>
      document.removeEventListener('visibilitychange', refreshWithdrawals)
  }, [view])

  useEffect(() => {
    let current = true
    getAffiliateSummary()
      .then((res) => {
        if (!current) return
        if (!res.success || !res.data) throw new Error(res.message)
        setSummaryError(false)
        setMonthReference(Date.now())
        setSummary(res.data)
      })
      .catch(() => {
        if (current) {
          setSummary(null)
          setSummaryError(true)
        }
      })
    return () => {
      current = false
    }
  }, [refresh])

  useEffect(() => {
    if (query.trim() === search) return
    const timer = window.setTimeout(() => {
      setSearch(query.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [query, search])

  useEffect(() => {
    if (!summary || view === 'overview') return
    let current = true
    const request = async () => {
      if (!current) return
      setLoading(true)
      setListError(false)
      if (view === 'records') {
        const res = await getAffiliateRecords(page, pageSize, { month, kind })
        if (!res.success || !res.data) throw new Error(res.message)
        if (current) {
          setRecords(res.data.items ?? [])
          setTotal(res.data.total)
        }
      } else if (view === 'invitees') {
        const res = await getAffiliateInvitees(page, pageSize, search)
        if (!res.success || !res.data) throw new Error(res.message)
        if (current) {
          setInvitees(res.data.items ?? [])
          setTotal(res.data.total)
        }
      } else if (view === 'withdrawals') {
        const res = await getAffiliateWithdrawals(page, pageSize)
        if (!res.success || !res.data) throw new Error(res.message)
        if (current) {
          const items = res.data.items ?? []
          setWithdrawals(items)
          setDetail((previous) => {
            if (!previous || !('account_type' in previous)) return previous
            return items.find((item) => item.id === previous.id) ?? previous
          })
          setTotal(res.data.total)
        }
      } else {
        const res = await getAffiliateLeaderboard(20)
        if (!res.success || !res.data) throw new Error(res.message)
        if (current) {
          setRanking(res.data.items ?? [])
          setTotal(res.data.items?.length ?? 0)
        }
      }
    }
    void Promise.resolve()
      .then(request)
      .catch(() => {
        if (current) setListError(true)
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [summary, view, page, month, kind, search])

  const selectView = (next: View) => {
    setChartFocus(null)
    void navigate({ to: `${props.basePath}/${viewPaths[next]}` as never })
  }
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(t('Copied'))
    } catch {
      toast.error(t('Copy failed'))
    }
  }
  const openMoney = (next: 'transfer' | 'withdraw') => {
    setAmount('')
    setAccount('')
    setAccountName('')
    setNote('')
    setMethod(methods[0]?.value ?? '')
    setModal(next)
  }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!summary || submitting.current) return
    const quota = parseBillingAmountToQuota(Number(amount))
    if (
      !Number.isFinite(Number(amount)) ||
      !Number.isSafeInteger(quota) ||
      quota <= 0
    ) {
      toast.error(t('Enter a valid amount'))
      return
    }
    if (quota > summary.aff_quota) {
      toast.error(t('Affiliate balance is insufficient'))
      return
    }
    if (modal === 'withdraw' && quota < summary.affiliate_min_withdraw_quota) {
      toast.error(t('Below minimum withdraw amount'))
      return
    }
    if (
      modal === 'withdraw' &&
      (!summary.affiliate_withdraw_enabled ||
        !methods.some((item) => item.value === method))
    ) {
      return
    }
    if (modal === 'transfer' && !summary.affiliate_transfer_enabled) return
    submitting.current = true
    setBusy(true)
    try {
      const res =
        modal === 'transfer'
          ? await transferAffiliateQuota({ quota })
          : await createAffiliateWithdrawal({
              amount: quota,
              account_type: method,
              account_no: method === 'balance' ? '' : account.trim(),
              account_name: accountName.trim() || undefined,
              note: note.trim() || undefined,
            })
      if (!res.success) throw new Error(res.message || 'Request failed')
      toast.success(
        t(
          modal === 'transfer'
            ? 'Transfer completed'
            : 'Withdrawal request sent'
        )
      )
      setModal(null)
      setRefresh((value) => value + 1)
      if (modal === 'transfer') {
        void getSelf()
          .then((response) => {
            const auth = useAuthStore.getState().auth
            if (
              response.success &&
              response.data &&
              auth.user?.id === response.data.id
            ) {
              auth.setUser(response.data)
            }
          })
          .catch(() => undefined)
      }
    } catch (error) {
      toast.error(t(error instanceof Error ? error.message : 'Request failed'))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }
  const resetCode = async () => {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    try {
      const res = await resetAffiliateCode()
      if (!res.success) {
        throw new Error(res.message || 'Failed to reset invitation code')
      }
      setModal(null)
      setRefresh((value) => value + 1)
      toast.success(t('Invitation code reset'))
    } catch (error) {
      toast.error(t(error instanceof Error ? error.message : 'Request failed'))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }
  const exportPage = () => {
    const rows = [
      [
        t('Order number'),
        t('Date'),
        t('Commission %'),
        t('Commission'),
        t('Original commission'),
        t('Reversed commission'),
        t('Status'),
        t('Available from'),
      ],
      ...records.map((row) => [
        row.trade_no,
        date(row.created_at),
        row.commission_percentage_snapshot,
        money(Math.max(0, row.commission_quota - (row.reversed_quota ?? 0))),
        money(row.commission_quota),
        money(row.reversed_quota ?? 0),
        t(commissionStatus[row.state ?? 'available'].label),
        row.available_at ? date(row.available_at) : '—',
      ]),
    ]
    const csv = rows
      .map((row) =>
        row
          .map(
            (value) =>
              `"${String(value)
                .replace(/^[=+@-]/, "'")
                .replaceAll('"', '""')}"`
          )
          .join(',')
      )
      .join('\r\n')
    const url = URL.createObjectURL(
      new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    )
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'affiliate-earnings-page.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }
  const chart = summary?.daily_commissions?.slice(-days) ?? []
  const chartMax = Math.max(1, ...chart.map((item) => item.quota))
  const tabViews: View[] = ['records', 'withdrawals', 'invitees', 'overview']
  if (summary?.affiliate_leaderboard_enabled) tabViews.push('leaderboard')
  const monthOptions = Array.from({ length: 12 }, (_, index) => {
    const value = new Date(monthReference)
    value.setDate(1)
    value.setMonth(value.getMonth() - index)
    return {
      value: `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`,
      label: value.toLocaleDateString(toIntlLocale(i18n.language), {
        year: 'numeric',
        month: 'short',
      }),
    }
  })
  let modalTitle = t('Referral rules')
  if (modal === 'qr') modalTitle = t('Invitation QR code')
  if (modal === 'reset') modalTitle = t('Reset invitation code')
  if (modal === 'withdraw') modalTitle = t('Request withdrawal')
  if (modal === 'transfer') modalTitle = t('Transfer to Credits')

  return (
    <Main>
      <div className='affiliate-scroll min-h-0 flex-1 overflow-auto'>
        <div className={AFFILIATE_CONTENT_FRAME_CLASS}>
          <header className='aff-heading'>
            <div>
              <div className='text-muted-foreground mb-3 flex items-center gap-2 text-xs'>
                <span
                  className='grid size-4 grid-cols-2 gap-0.5'
                  aria-hidden='true'
                >
                  {[0, 1, 2, 3].map((index) => (
                    <i
                      key={index}
                      className={
                        index % 3 === 0
                          ? 'bg-primary rounded-xs'
                          : 'bg-primary/30 rounded-xs'
                      }
                    />
                  ))}
                </span>
                {t('Referral Plan')}
              </div>
              <h1>{t('Make every recommendation count.')}</h1>
              <p className='text-muted-foreground mt-2 text-sm leading-6'>
                {t(
                  'Share what you enjoy. Track your referrals and earnings here.'
                )}
              </p>
            </div>
            <div className='flex shrink-0 gap-2'>
              <Button
                variant='outline'
                size='icon'
                aria-label={t('Reload')}
                onClick={() => setRefresh((value) => value + 1)}
              >
                <RefreshCw className='size-4' />
              </Button>
              {isAdmin && (
                <Button
                  variant='outline'
                  size='icon'
                  aria-label={t('Affiliate Settings')}
                  onClick={() =>
                    void navigate({ to: `${props.basePath}/settings` as never })
                  }
                >
                  <Settings2 className='size-4' />
                </Button>
              )}
            </div>
          </header>
          {!summary && (
            <div
              role='status'
              className='aff-panel text-muted-foreground p-8 text-center text-sm'
            >
              {summaryError ? (
                t('Unable to load referral data. Please retry.')
              ) : (
                <Spinner className='mx-auto' />
              )}
            </div>
          )}
          {summary && (
            <div className='aff-layout'>
              <section className='aff-panel aff-balance'>
                <div className='aff-grid-surface p-5 sm:p-6'>
                  <h2 className='flex items-center gap-2.5 text-sm font-medium'>
                    <span className='aff-record-icon' data-kind='first'>
                      <Wallet className='size-4' />
                    </span>
                    {t('Available earnings')}
                  </h2>
                  <div className='mt-5 flex flex-wrap items-end justify-between gap-5'>
                    <div>
                      <p className='text-[40px] leading-tight font-semibold tracking-tight break-all tabular-nums sm:text-5xl'>
                        {money(summary.aff_quota)}
                      </p>
                    </div>
                    <div className='flex flex-wrap gap-2 max-sm:w-full'>
                      {summary.affiliate_transfer_enabled && (
                        <Button
                          tone='info'
                          disabled={(summary.aff_debt_quota ?? 0) > 0}
                          variant='outline'
                          className='max-sm:flex-1'
                          onClick={() => openMoney('transfer')}
                        >
                          {t('Transfer to Credits')}
                        </Button>
                      )}
                      {summary.affiliate_withdraw_enabled &&
                        methods.length > 0 && (
                          <Button
                            disabled={(summary.aff_debt_quota ?? 0) > 0}
                            variant='violet'
                            className='max-sm:flex-1'
                            onClick={() => openMoney('withdraw')}
                          >
                            {t('Request withdrawal')}
                            <ArrowRight className='size-4' />
                          </Button>
                        )}
                    </div>
                  </div>
                  <div className='aff-balance-meta text-muted-foreground mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-5'>
                    <span>
                      {t('Held earnings')}{' '}
                      <strong className='text-amber-700 dark:text-amber-400'>
                        {money(summary.aff_frozen_quota ?? 0)}
                      </strong>
                    </span>
                    {(summary.aff_debt_quota ?? 0) > 0 && (
                      <span className='text-red-600 dark:text-red-400'>
                        {t('Outstanding adjustment')}{' '}
                        <strong>{money(summary.aff_debt_quota ?? 0)}</strong>
                      </span>
                    )}
                    <span className='whitespace-nowrap'>
                      {t('Withdrawal in progress')}{' '}
                      <span className='text-foreground ml-1 tabular-nums'>
                        {money(summary.affiliate_withdrawing_quota ?? 0)}
                      </span>
                    </span>
                    <span className='whitespace-nowrap'>
                      {t('Minimum withdrawal: {{amount}}', {
                        amount: money(summary.affiliate_min_withdraw_quota),
                      })}
                    </span>
                  </div>
                  {summary.affiliate_withdraw_notice && (
                    <p className='text-muted-foreground mt-2 text-xs leading-5 wrap-anywhere whitespace-pre-wrap'>
                      {summary.affiliate_withdraw_notice}
                    </p>
                  )}
                </div>
                <div className='aff-summary'>
                  <button
                    type='button'
                    className='text-left'
                    onClick={() => selectView('overview')}
                  >
                    <span>{t('This month')}</span>
                    <strong>
                      {money(summary.month_commission_quota ?? 0)}
                    </strong>
                  </button>
                  <div>
                    <span>{t('Withdrawal in progress')}</span>
                    <strong>
                      {money(summary.affiliate_withdrawing_quota ?? 0)}
                    </strong>
                  </div>
                  <div>
                    <span>{t('Lifetime earnings')}</span>
                    <strong>{money(summary.aff_history_quota)}</strong>
                  </div>
                </div>
              </section>
              <aside className='aff-panel aff-invite'>
                <div className='aff-grid-surface border-b p-5 sm:p-6'>
                  <div className='mb-4 flex items-center justify-between gap-3 text-xs'>
                    <span className='aff-accent flex items-center gap-2'>
                      <Gift className='size-4' />
                      {t('Your referral rewards')}
                    </span>
                    <button
                      type='button'
                      className='text-muted-foreground hover:text-foreground'
                      onClick={() => setModal('rules')}
                    >
                      {t('View rules')} ↗
                    </button>
                  </div>
                  <h2 className='text-xl font-semibold tracking-tight'>
                    {t('Share once. Keep earning.')}
                  </h2>
                  <p className='text-muted-foreground mt-2 text-[13px] leading-6'>
                    {t(
                      'Earn from each friend’s first and repeat paid recharges.'
                    )}
                  </p>
                  <div className='aff-rates'>
                    <div>
                      <p>{t('First recharge commission')}</p>
                      <strong>
                        {summary.first_topup_percentage ?? '—'}
                        <small>%</small>
                      </strong>
                      <p>{t('Each friend’s first eligible paid recharge')}</p>
                    </div>
                    <div>
                      <p>{t('Repeat recharge commission')}</p>
                      <strong>
                        {summary.repeat_topup_percentage ?? '—'}
                        <small>%</small>
                      </strong>
                      <p>{t('Every eligible recharge after that')}</p>
                    </div>
                  </div>
                </div>
                <div className='p-5 sm:p-6'>
                  <h3 className='mb-4 flex items-center justify-between text-sm font-semibold'>
                    {t('Your invitation')}
                    <Link2 className='text-muted-foreground size-4' />
                  </h3>
                  <Label
                    htmlFor='affiliate-link'
                    className='text-muted-foreground mb-2 text-xs'
                  >
                    {t('Referral link')}
                  </Label>
                  <Input
                    id='affiliate-link'
                    readOnly
                    value={link}
                    className='truncate font-mono text-xs'
                  />
                  <div className='mt-2.5 flex gap-2'>
                    <Button
                      variant='secondary'
                      className='flex-1'
                      disabled={!link}
                      onClick={() => void copy(link)}
                    >
                      <Copy className='size-4' />
                      {t('Copy referral link')}
                    </Button>
                    <Button
                      variant='outline'
                      size='icon'
                      aria-label={t('Invitation QR code')}
                      disabled={!link}
                      onClick={() => setModal('qr')}
                    >
                      <QrCode className='size-4' />
                    </Button>
                  </div>
                  <div className='bg-muted/20 mt-4 flex items-center justify-between gap-2 rounded-md border border-dashed px-3 py-2'>
                    <span className='text-muted-foreground text-xs'>
                      {t('Invitation code')}
                    </span>
                    <div className='flex items-center gap-2'>
                      <code className='text-sm'>{summary.aff_code}</code>
                      <Button
                        variant='ghost'
                        size='icon'
                        aria-label={t('Copy invitation code')}
                        onClick={() => void copy(summary.aff_code)}
                      >
                        <Copy className='size-4' />
                      </Button>
                    </div>
                  </div>
                  <AffiliateCampaigns />
                  {(summary.affiliate_code_reset_limit ?? 0) > 0 && (
                    <div className='mt-1 text-right'>
                      <button
                        type='button'
                        disabled={
                          busy || !summary.affiliate_code_reset_remaining
                        }
                        onClick={() => setModal('reset')}
                        className='text-muted-foreground min-h-8 text-xs disabled:opacity-50'
                      >
                        {t('Reset code · {{count}} left', {
                          count: summary.affiliate_code_reset_remaining ?? 0,
                        })}
                      </button>
                    </div>
                  )}
                  <dl className='mt-4 grid grid-cols-2 gap-y-2 divide-x border-t pt-4'>
                    <div className='row-span-2 grid grid-rows-subgrid pr-4'>
                      <dt className='text-muted-foreground text-xs'>
                        {t('Invited users')}
                      </dt>
                      <dd className='text-2xl font-semibold tabular-nums'>
                        {summary.aff_count}
                      </dd>
                    </div>
                    <div className='row-span-2 grid grid-rows-subgrid pl-4'>
                      <dt className='text-muted-foreground text-xs'>
                        {t('Paying users')}
                      </dt>
                      <dd className='text-2xl font-semibold tabular-nums'>
                        {summary.paid_invitees ?? 0}
                      </dd>
                    </div>
                  </dl>
                  <button
                    type='button'
                    className='aff-accent mt-4 flex min-h-9 w-full items-center justify-between border-t pt-3 text-xs font-medium'
                    onClick={() => selectView('invitees')}
                  >
                    {t('View invited users')}
                    <ArrowRight className='size-4' />
                  </button>
                </div>
              </aside>
              <section className='aff-panel aff-records'>
                <Tabs
                  value={view}
                  onValueChange={(value) => selectView(value as View)}
                >
                  <TabsList className='h-auto w-full justify-start gap-5 overflow-x-auto rounded-none border-b bg-transparent px-4 py-0'>
                    {tabViews.map((tab) => (
                      <TabsTrigger key={tab} value={tab} className='aff-tab'>
                        {t(viewKeys[tab])}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  <TabsContent value={view} className='mt-0'>
                    {view === 'records' && (
                      <div className='aff-filters'>
                        <select
                          aria-label={t('Date')}
                          className='aff-select'
                          value={month}
                          onChange={(event) => {
                            setMonth(event.target.value)
                            setPage(1)
                          }}
                        >
                          <option value=''>{t('All time')}</option>
                          {monthOptions.map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                        <select
                          className='aff-select'
                          aria-label={t('Type')}
                          value={kind}
                          onChange={(event) => {
                            setKind(event.target.value)
                            setPage(1)
                          }}
                        >
                          <option value=''>{t('All types')}</option>
                          <option value='first'>
                            {t('First recharge commission')}
                          </option>
                          <option value='repeat'>
                            {t('Repeat recharge commission')}
                          </option>
                          <option value='legacy'>
                            {t('Historical commission')}
                          </option>
                        </select>
                        <Button
                          tone='info'
                          variant='outline'
                          size='sm'
                          className='ml-auto'
                          disabled={loading || listError || !records.length}
                          onClick={exportPage}
                        >
                          <Download className='size-4' />
                          {t('Export this page')}
                        </Button>
                      </div>
                    )}
                    {view === 'invitees' && (
                      <div className='aff-filters'>
                        <Label
                          htmlFor='affiliate-user-search'
                          className='sr-only'
                        >
                          {t('Search users or ID')}
                        </Label>
                        <div className='flex items-center gap-2'>
                          <Search className='text-muted-foreground size-4' />
                          <Input
                            id='affiliate-user-search'
                            ref={searchInput}
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={t('Search users or ID')}
                          />
                        </div>
                      </div>
                    )}
                    {view === 'overview' ? (
                      <div className='p-5'>
                        <div className='flex flex-wrap items-center justify-between gap-3'>
                          <h2 className='text-sm font-semibold'>
                            {t('Earnings trend')}
                          </h2>
                          <div className='flex gap-1'>
                            {[7, 30].map((count) => (
                              <Button
                                key={count}
                                size='sm'
                                variant={days === count ? 'secondary' : 'ghost'}
                                onClick={() => {
                                  setDays(count)
                                  setChartFocus(null)
                                }}
                              >
                                {t('Last {{count}} days', { count })}
                              </Button>
                            ))}
                          </div>
                        </div>
                        <p className='mt-3 text-2xl font-semibold'>
                          {money(
                            chart.reduce((sum, item) => sum + item.quota, 0)
                          )}
                        </p>
                        <p
                          className='text-muted-foreground mt-2 min-h-5 text-xs'
                          aria-live='polite'
                        >
                          {chartFocus
                            ? `${chartFocus.date} · ${money(chartFocus.quota)}`
                            : t('Hover or focus to see daily earnings.')}
                        </p>
                        <div className='aff-chart mt-4 flex h-40 gap-0.5'>
                          {chart.map((item) => (
                            <button
                              type='button'
                              key={item.date}
                              className='aff-chart-point'
                              aria-label={`${item.date}: ${money(item.quota)}`}
                              onPointerMove={() => setChartFocus(item)}
                              onFocus={() => setChartFocus(item)}
                              onClick={() => setChartFocus(item)}
                            >
                              <span
                                className='aff-chart-bar'
                                style={{
                                  height: `${(Math.max(0, item.quota) / chartMax) * 90}%`,
                                }}
                              />
                            </button>
                          ))}
                        </div>
                        <div className='text-muted-foreground mt-2 flex justify-between text-[11px]'>
                          <span>{chart[0]?.date}</span>
                          <span>{chart.at(-1)?.date}</span>
                        </div>
                      </div>
                    ) : (
                      <>
                        {loading && (
                          <div className='p-12' role='status'>
                            <Spinner className='mx-auto' />
                          </div>
                        )}
                        {!loading && listError && (
                          <p
                            className='text-muted-foreground p-10 text-center text-sm'
                            role='alert'
                          >
                            {t('Unable to load referral data. Please retry.')}
                          </p>
                        )}
                        {!loading && !listError && total === 0 && (
                          <p className='text-muted-foreground p-10 text-center text-sm'>
                            {t('No matching records.')}
                          </p>
                        )}
                        {!loading && !listError && total > 0 && (
                          <Table>
                            <TableHeader>
                              <TableRow>
                                {view === 'records' && (
                                  <>
                                    <TableHead>{t('Source / Date')}</TableHead>
                                    <TableHead className='aff-mobile-hide'>
                                      {t('Commission %')}
                                    </TableHead>
                                    <TableHead>{t('Status')}</TableHead>
                                    <TableHead>{t('Earnings')}</TableHead>
                                  </>
                                )}
                                {view === 'invitees' && (
                                  <>
                                    <TableHead>{t('User')}</TableHead>
                                    <TableHead className='aff-mobile-hide'>
                                      {t('Joined')}
                                    </TableHead>
                                    <TableHead>{t('Paid recharges')}</TableHead>
                                    <TableHead>{t('Commission')}</TableHead>
                                  </>
                                )}
                                {view === 'withdrawals' && (
                                  <>
                                    <TableHead>{t('Withdrawal')}</TableHead>
                                    <TableHead>{t('Status')}</TableHead>
                                    <TableHead>{t('Amount')}</TableHead>
                                  </>
                                )}
                                {view === 'leaderboard' && (
                                  <>
                                    <TableHead>{t('Rank')}</TableHead>
                                    <TableHead>{t('User')}</TableHead>
                                    <TableHead>{t('Earnings')}</TableHead>
                                  </>
                                )}
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {view === 'records' &&
                                records.map((row) => (
                                  <TableRow key={row.id}>
                                    <TableCell>
                                      <button
                                        type='button'
                                        className='flex items-center gap-2.5 text-left'
                                        onClick={() => setDetail(row)}
                                      >
                                        <span
                                          className='aff-record-icon'
                                          data-kind={row.commission_kind}
                                        >
                                          {row.commission_kind === 'first' ? (
                                            <Gift className='size-4' />
                                          ) : (
                                            <Repeat2 className='size-4' />
                                          )}
                                        </span>
                                        <span>
                                          <span className='block font-medium'>
                                            {t(
                                              kindKeys[
                                                row.commission_kind || 'legacy'
                                              ]
                                            )}
                                          </span>
                                          <span className='text-muted-foreground mt-1 block text-[11px]'>
                                            {new Date(
                                              row.created_at * 1000
                                            ).toLocaleDateString(
                                              toIntlLocale(i18n.language)
                                            )}
                                          </span>
                                        </span>
                                      </button>
                                    </TableCell>
                                    <TableCell className='aff-mobile-hide'>
                                      {row.commission_percentage_snapshot}%
                                    </TableCell>
                                    <TableCell>
                                      <span
                                        className='aff-status'
                                        data-status={
                                          commissionStatus[
                                            row.state ?? 'available'
                                          ].style
                                        }
                                      >
                                        {t(
                                          commissionStatus[
                                            row.state ?? 'available'
                                          ].label
                                        )}
                                      </span>
                                      {row.state === 'frozen' &&
                                        !!row.available_at && (
                                          <p className='text-muted-foreground mt-1 text-xs'>
                                            {t('Available from')}{' '}
                                            {date(row.available_at)}
                                          </p>
                                        )}
                                    </TableCell>
                                    <TableCell className='font-semibold tabular-nums'>
                                      {money(
                                        Math.max(
                                          0,
                                          row.commission_quota -
                                            (row.reversed_quota ?? 0)
                                        )
                                      )}
                                      {!!row.reversed_quota && (
                                        <p className='mt-1 text-xs font-normal text-red-600 dark:text-red-400'>
                                          {t('Reversed commission')} −
                                          {money(row.reversed_quota)}
                                        </p>
                                      )}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              {view === 'invitees' &&
                                invitees.map((row) => (
                                  <TableRow key={row.invitee_id}>
                                    <TableCell>
                                      <div className='flex items-center gap-2'>
                                        <Users className='aff-mobile-hide text-muted-foreground size-4' />
                                        <div>
                                          {row.invitee_display_name ||
                                            row.invitee_username ||
                                            '—'}
                                          <p className='text-muted-foreground mt-1 text-[11px]'>
                                            ID {row.invitee_id}
                                          </p>
                                        </div>
                                      </div>
                                    </TableCell>
                                    <TableCell className='aff-mobile-hide'>
                                      {new Date(
                                        row.created_at * 1000
                                      ).toLocaleDateString(
                                        toIntlLocale(i18n.language)
                                      )}
                                    </TableCell>
                                    <TableCell>
                                      {row.commission_count ?? 0}
                                    </TableCell>
                                    <TableCell className='font-semibold'>
                                      {money(row.commission_quota ?? 0)}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              {view === 'withdrawals' &&
                                withdrawals.map((row) => (
                                  <TableRow key={row.id}>
                                    <TableCell>
                                      <button
                                        type='button'
                                        className='block max-w-48 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600'
                                        onClick={() => setDetail(row)}
                                      >
                                        <span className='inline-flex items-center gap-2 font-medium'>
                                          {getAffiliateAccountTypeLabel(
                                            row.account_type,
                                            t
                                          )}
                                          <span className='text-xs text-blue-700 dark:text-blue-300'>
                                            {t('Details')}
                                          </span>
                                        </span>
                                        <span className='text-muted-foreground mt-1 block text-[11px]'>
                                          {new Date(
                                            row.created_at * 1000
                                          ).toLocaleDateString(
                                            toIntlLocale(i18n.language)
                                          )}
                                        </span>
                                        {row.review_note?.trim() && (
                                          <span className='mt-1 line-clamp-2 max-w-32 text-xs leading-5 wrap-anywhere whitespace-pre-wrap sm:max-w-48'>
                                            <span className='text-muted-foreground mr-1'>
                                              {row.status === 'rejected'
                                                ? t('Rejection reason')
                                                : t('Review note')}
                                            </span>
                                            {row.review_note.trim()}
                                          </span>
                                        )}
                                      </button>
                                    </TableCell>
                                    <TableCell>
                                      <span
                                        className='aff-status'
                                        data-status={row.status}
                                      >
                                        {t(statusKeys[row.status])}
                                      </span>
                                    </TableCell>
                                    <TableCell className='font-semibold'>
                                      <WithdrawalAmount withdrawal={row} />
                                    </TableCell>
                                  </TableRow>
                                ))}
                              {view === 'leaderboard' &&
                                ranking.map((row, index) => (
                                  <TableRow key={row.inviter_id}>
                                    <TableCell>
                                      {String(index + 1).padStart(2, '0')}
                                    </TableCell>
                                    <TableCell>
                                      {row.inviter_display_name ||
                                        row.inviter_username ||
                                        '—'}
                                    </TableCell>
                                    <TableCell className='font-semibold'>
                                      {money(row.commission_quota)}
                                    </TableCell>
                                  </TableRow>
                                ))}
                            </TableBody>
                          </Table>
                        )}
                        {view !== 'leaderboard' && (
                          <div className='aff-pagination'>
                            <span>
                              {t('{{count}} records', { count: total })}
                            </span>
                            <div className='flex items-center gap-3'>
                              <Button
                                variant='outline'
                                size='sm'
                                disabled={loading || page <= 1}
                                onClick={() => setPage((value) => value - 1)}
                              >
                                {t('Previous')}
                              </Button>
                              <span>
                                {page} /{' '}
                                {Math.max(1, Math.ceil(total / pageSize))}
                              </span>
                              <Button
                                variant='outline'
                                size='sm'
                                disabled={loading || page * pageSize >= total}
                                onClick={() => setPage((value) => value + 1)}
                              >
                                {t('Next')}
                              </Button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </TabsContent>
                </Tabs>
              </section>
            </div>
          )}
          <Dialog
            open={modal !== null}
            onOpenChange={(open) => {
              if (!open && !busy) setModal(null)
            }}
          >
            <DialogContent className='max-h-[85dvh] overflow-y-auto sm:max-w-[480px]'>
              <DialogHeader>
                <DialogTitle>{modalTitle}</DialogTitle>
                <DialogDescription>
                  {modal === 'qr'
                    ? t('Scan to open your invitation link.')
                    : t('Referral Plan')}
                </DialogDescription>
              </DialogHeader>
              {modal === 'qr' && link && (
                <div className='grid justify-items-center gap-4 py-3'>
                  <div className='rounded-lg border bg-white p-4'>
                    <QRCodeSVG value={link} size={216} level='M' />
                  </div>
                  <p className='text-muted-foreground max-w-full text-center text-xs break-all'>
                    {link}
                  </p>
                  <Button variant='outline' onClick={() => void copy(link)}>
                    <Copy className='size-4' />
                    {t('Copy referral link')}
                  </Button>
                </div>
              )}
              {modal === 'rules' && (
                <AffiliateRules
                  first={summary?.first_topup_percentage}
                  repeat={summary?.repeat_topup_percentage}
                  holdDays={summary?.affiliate_hold_days}
                />
              )}
              {modal === 'reset' && (
                <div className='space-y-5'>
                  <p className='text-muted-foreground text-sm leading-6'>
                    {t(
                      'Your current invitation link will stop working. Existing referral relationships stay unchanged.'
                    )}
                  </p>
                  <Button
                    variant='destructive'
                    className='w-full'
                    disabled={busy}
                    onClick={() => void resetCode()}
                  >
                    {busy ? <Spinner /> : t('Confirm')}
                  </Button>
                </div>
              )}
              {(modal === 'transfer' || modal === 'withdraw') && (
                <form
                  className='space-y-4'
                  onSubmit={(event) => void submit(event)}
                >
                  <div className='bg-muted/30 rounded-md border p-4 text-sm'>
                    {t('Available earnings')}
                    <strong className='ml-2'>
                      {money(summary?.aff_quota ?? 0)}
                    </strong>
                  </div>
                  {modal === 'withdraw' && (
                    <div className='space-y-2'>
                      <Label htmlFor='aff-method'>{t('Withdraw method')}</Label>
                      <select
                        id='aff-method'
                        value={method}
                        onChange={(event) => setMethod(event.target.value)}
                        className='aff-select w-full'
                        required
                      >
                        {methods.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className='space-y-2'>
                    <div className='flex justify-between'>
                      <Label htmlFor='aff-amount'>{t('Amount')}</Label>
                      <button
                        type='button'
                        className='text-muted-foreground text-xs'
                        onClick={() =>
                          setAmount(
                            String(
                              Math.floor(
                                quotaToBillingAmount(summary?.aff_quota ?? 0) *
                                  100
                              ) / 100
                            )
                          )
                        }
                      >
                        {t('Use available balance')}
                      </button>
                    </div>
                    <Input
                      id='aff-amount'
                      type='number'
                      inputMode='decimal'
                      step='0.01'
                      min='0.01'
                      max={quotaToBillingAmount(summary?.aff_quota ?? 0)}
                      required
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                    />
                  </div>
                  {modal === 'withdraw' && method !== 'balance' && (
                    <>
                      <div className='space-y-2'>
                        <Label htmlFor='aff-account'>
                          {t('Account details')}
                        </Label>
                        <Input
                          id='aff-account'
                          value={account}
                          maxLength={255}
                          required
                          onChange={(event) => setAccount(event.target.value)}
                        />
                      </div>
                      {method === 'usdt' ? (
                        <p className='text-muted-foreground text-xs'>
                          USDT · BSC (BEP20)
                        </p>
                      ) : (
                        <div className='space-y-2'>
                          <Label htmlFor='aff-name'>{t('Account name')}</Label>
                          <Input
                            id='aff-name'
                            value={accountName}
                            maxLength={255}
                            onChange={(event) =>
                              setAccountName(event.target.value)
                            }
                          />
                        </div>
                      )}
                    </>
                  )}
                  {modal === 'withdraw' && (
                    <div className='space-y-2'>
                      <Label htmlFor='aff-note'>{t('Request note')}</Label>
                      <Input
                        id='aff-note'
                        value={note}
                        maxLength={500}
                        onChange={(event) => setNote(event.target.value)}
                      />
                      {summary?.affiliate_withdraw_notice && (
                        <p className='text-muted-foreground text-xs leading-5 wrap-anywhere whitespace-pre-wrap'>
                          {summary.affiliate_withdraw_notice}
                        </p>
                      )}
                    </div>
                  )}
                  <Button className='w-full' type='submit' disabled={busy}>
                    {busy ? <Spinner /> : t('Confirm')}
                  </Button>
                </form>
              )}
            </DialogContent>
          </Dialog>
          <Dialog
            open={detail !== null}
            onOpenChange={(open) => {
              if (!open) setDetail(null)
            }}
          >
            <DialogContent className='max-h-[90dvh] overflow-y-auto'>
              <DialogHeader>
                <DialogTitle>{t('Transaction details')}</DialogTitle>
                <DialogDescription>{t('Referral Plan')}</DialogDescription>
              </DialogHeader>
              {detail && (
                <dl className='aff-detail'>
                  <div>
                    <dt>
                      {'commission_quota' in detail
                        ? t('Amount')
                        : t('Requested amount')}
                    </dt>
                    <dd>
                      {'commission_quota' in detail
                        ? money(
                            Math.max(
                              0,
                              detail.commission_quota -
                                (detail.reversed_quota ?? 0)
                            )
                          )
                        : formatWithdrawalAmount(detail.amount)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('Date')}</dt>
                    <dd>{date(detail.created_at)}</dd>
                  </div>
                  {'commission_quota' in detail ? (
                    <>
                      <div>
                        <dt>{t('Order number')}</dt>
                        <dd>{detail.trade_no}</dd>
                      </div>
                      <div>
                        <dt>{t('User ID')}</dt>
                        <dd>{detail.user_id}</dd>
                      </div>
                      <div>
                        <dt>{t('Commission %')}</dt>
                        <dd>{detail.commission_percentage_snapshot}%</dd>
                      </div>
                      <div>
                        <dt>{t('Original commission')}</dt>
                        <dd>{money(detail.commission_quota)}</dd>
                      </div>
                      <div>
                        <dt>{t('Reversed commission')}</dt>
                        <dd>{money(detail.reversed_quota ?? 0)}</dd>
                      </div>
                      <div>
                        <dt>{t('Status')}</dt>
                        <dd>
                          {t(
                            commissionStatus[detail.state ?? 'available'].label
                          )}
                        </dd>
                      </div>
                      {!!detail.available_at && (
                        <div>
                          <dt>{t('Available from')}</dt>
                          <dd>{date(detail.available_at)}</dd>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {detail.status === 'partial' && (
                        <>
                          <div>
                            <dt>{t('Paid amount')}</dt>
                            <dd>
                              {formatWithdrawalAmount(detail.paid_amount)}
                            </dd>
                          </div>
                          <div>
                            <dt>{t('Returned to referral earnings')}</dt>
                            <dd>
                              {formatWithdrawalAmount(detail.returned_amount)}
                            </dd>
                          </div>
                        </>
                      )}
                      <div>
                        <dt>{t('Withdraw method')}</dt>
                        <dd>
                          {getAffiliateAccountTypeLabel(detail.account_type, t)}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('Status')}</dt>
                        <dd>{t(statusKeys[detail.status])}</dd>
                      </div>
                      {detail.note?.trim() && (
                        <div>
                          <dt>{t('Request note')}</dt>
                          <dd className='whitespace-pre-wrap'>
                            {detail.note.trim()}
                          </dd>
                        </div>
                      )}
                      {detail.review_note?.trim() && (
                        <div>
                          <dt>
                            {detail.status === 'rejected'
                              ? t('Rejection reason')
                              : t('Review note')}
                          </dt>
                          <dd className='whitespace-pre-wrap'>
                            {detail.review_note.trim()}
                          </dd>
                        </div>
                      )}
                    </>
                  )}
                </dl>
              )}
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </Main>
  )
}
