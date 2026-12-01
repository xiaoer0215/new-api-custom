import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Gift,
  Info,
  Plus,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { getSecurityKeyStatus } from '@/features/security/api'
import { getGroups } from '@/features/users/api'
import { getUserAvatarUrl } from '@/lib/avatar'
import { formatRedPacketQuota, parseQuotaFromDollars } from '@/lib/format'
import { ROLE } from '@/lib/roles'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import {
  claimRedPacket,
  createRedPacket,
  getActiveRedPackets,
  sendRedPacketVerificationCode,
  type CreateRedPacketPayload,
} from './api'
import { RedPacketUserSelector } from './red-packet-user-selector'
import {
  getLocalizedRedPacketText,
  serializeRedPacketRecipientIds,
  type RedPacket,
  type RedPacketRecipient,
} from './types'

type RedPacketTemplate = '1' | '2' | '3' | '4' | '5' | '6'
const QUICK_RED_PACKET_TITLE = 'Red Packet'
const RED_PACKET_CONTENT_LANGUAGES = [
  {
    key: 'zh',
    contentLabel: 'Chinese content',
    titleLabel: 'Chinese title',
    descriptionLabel: 'Chinese description',
  },
  {
    key: 'en',
    contentLabel: 'English content',
    titleLabel: 'English title',
    descriptionLabel: 'English description',
  },
] as const

function getRedPacketFormFallback(values: Record<string, string>) {
  for (const language of RED_PACKET_CONTENT_LANGUAGES) {
    const value = values[language.key]?.trim()
    if (value) return value
  }
  return ''
}

const RED_PACKET_PAGE_SIZE = 24

const redPacketThemes: Record<
  RedPacketTemplate,
  {
    card: string
    decor: string
    label: string
    badge: string
    amount: string
    button: string
    claimed: string
    layout: string
  }
> = {
  '1': {
    card: 'border-[#f4c96b]/70 bg-[#a91224] text-white',
    decor: 'border-[#f6d276]/25',
    label: 'text-[#ffe8a4]',
    badge: 'border-[#f8d985]/60 bg-[#f8d985]/15 text-[#ffe8a4]',
    amount: 'text-[#ffe18d]',
    button: 'border-[#f8d985] bg-[#f8d985] text-[#871322] hover:bg-[#ffe9a9]',
    claimed: 'border-[#f8d985]/60 bg-[#f8d985]/15 text-[#ffe8a4]',
    layout: 'space-y-3 p-4',
  },
  '2': {
    card: 'border-[#f4c96b]/70 bg-[#a91224] text-white',
    decor: 'border-[#f6d276]/30 border-dashed',
    label: 'text-[#ffe8a4]',
    badge: 'border-[#f8d985]/60 bg-[#f8d985]/15 text-[#ffe8a4]',
    amount: 'text-[#ffe18d]',
    button: 'border-[#f8d985] bg-[#f8d985] text-[#871322] hover:bg-[#ffe9a9]',
    claimed: 'border-[#f8d985]/60 bg-[#f8d985]/15 text-[#ffe8a4]',
    layout: 'space-y-2 p-4',
  },
  '3': {
    card: 'border-[#f4c96b]/70 bg-[#a91224] text-white',
    decor: 'border-[#f6d276]/45 border-double',
    label: 'text-[#ffe8a4]',
    badge: 'border-[#f8d985]/60 bg-[#f8d985]/15 text-[#ffe8a4]',
    amount: 'text-[#ffe18d]',
    button: 'border-[#f8d985] bg-[#f8d985] text-[#871322] hover:bg-[#ffe9a9]',
    claimed: 'border-[#f8d985]/60 bg-[#f8d985]/15 text-[#ffe8a4]',
    layout: 'space-y-4 p-4',
  },
  '4': {
    card: 'red-packet-template4-card border-[#fbbf24]/40 text-white',
    decor: 'border-[#fbbf24]/25',
    label: 'text-[#fbbf24]',
    badge: 'border-[#fbbf24]/50 bg-[#fbbf24]/10 text-[#fbbf24]',
    amount: 'text-[#fbbf24]',
    button: 'border-[#fbbf24] bg-[#fbbf24] text-[#27272a] hover:bg-[#fcd34d]',
    claimed: 'border-[#fbbf24]/50 bg-[#fbbf24]/10 text-[#fbbf24]',
    layout: 'space-y-3 p-4',
  },
  '5': {
    card: 'red-packet-template5-list-card border-[#facc15]/60 text-white',
    decor: 'border-[#facc15]/30',
    label: 'text-[#fef08a]',
    badge: 'border-[#facc15]/60 bg-[#facc15]/15 text-[#fef08a]',
    amount: 'text-[#fef08a]',
    button: 'border-[#facc15] bg-[#facc15] text-[#7f1d1d] hover:bg-[#fef08a]',
    claimed: 'border-[#facc15]/60 bg-[#facc15]/15 text-[#fef08a]',
    layout: 'space-y-3 p-4',
  },
  '6': {
    card: 'red-packet-template6-list-card border-[#38bdf8]/50 text-white',
    decor: 'border-[#38bdf8]/25',
    label: 'text-[#38bdf8]',
    badge: 'border-[#38bdf8]/60 bg-[#38bdf8]/10 text-[#38bdf8]',
    amount: 'text-[#38bdf8]',
    button: 'border-[#38bdf8] bg-[#38bdf8] text-[#020617] hover:bg-[#7dd3fc]',
    claimed: 'border-[#38bdf8]/60 bg-[#38bdf8]/10 text-[#38bdf8]',
    layout: 'space-y-3 p-4',
  },
}

function toLocalInputTime(timestamp: number) {
  const date = new Date(timestamp * 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fromLocalInputTime(value: string) {
  const timestamp = new Date(value).getTime()
  return Number.isFinite(timestamp) ? Math.floor(timestamp / 1000) : 0
}

function statusLabel(packet: RedPacket, t: (key: string) => string) {
  if (packet.status === 'pending') return t('Scheduled')
  if (packet.remaining_count <= 0) return t('Fully claimed')
  if (packet.status === 'completed') return t('Red packet ended')
  if (packet.status === 'expired') return t('Expired')
  if (packet.status === 'canceled') return t('Canceled')
  return t('Active')
}

function eligibilityRequirements(
  packet: RedPacket,
  t: (key: string) => string
) {
  const requirements: string[] = []
  if ((packet.min_registration_days ?? 0) > 0) {
    requirements.push(
      `${t('Minimum registration days')}: ${packet.min_registration_days}`
    )
  }
  if ((packet.min_consumed_quota ?? 0) > 0) {
    requirements.push(
      `${t('Minimum consumed quota')}: ${formatRedPacketQuota(packet.min_consumed_quota ?? 0)}`
    )
  }
  if (
    (packet.min_registration_days ?? 0) > 0 &&
    (packet.min_consumed_quota ?? 0) > 0
  ) {
    requirements.push(
      packet.eligibility_mode === 'all'
        ? t('All Must Match (AND)')
        : t('Any Match (OR)')
    )
  }
  if (packet.allowed_groups?.trim()) {
    requirements.push(`${t('Allowed user groups')}: ${packet.allowed_groups}`)
  }
  if (packet.whitelist_user_ids?.trim()) {
    requirements.push(t('Whitelist enabled'))
  }
  if (packet.blacklist_user_ids?.trim()) {
    requirements.push(t('Blacklist enabled'))
  }
  if (packet.prevent_duplicate_ip) {
    requirements.push(t('Block duplicate IP claims'))
  }
  return requirements
}

function localizeEligibilityReason(reason: string, t: TFunction) {
  const normalized = reason.trim().toLowerCase()
  if (normalized === 'account is blacklisted') {
    return t('Account is blacklisted')
  }
  if (normalized === 'account is not on the whitelist') {
    return t('Account is not on the whitelist')
  }
  if (normalized === 'user group is not eligible') {
    return t('User group is not eligible')
  }
  const registrationMatch = normalized.match(
    /^registration is less than (\d+) days$/
  )
  if (registrationMatch) {
    return t('Registration is less than {{days}} days', {
      days: registrationMatch[1],
    })
  }
  const quotaMatch = normalized.match(/^consumed quota is below (\d+)$/)
  if (quotaMatch) {
    return t('Consumed quota is below {{quota}}', {
      quota: formatRedPacketQuota(Number(quotaMatch[1])),
    })
  }
  if (normalized === 'another account from this ip already claimed') {
    return t('Another account from this IP already claimed')
  }
  return reason
}

export function RedPacketsPage() {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((state) => state.auth.user)
  const isAdmin = (user?.role ?? 0) >= ROLE.ADMIN
  const queryClient = useQueryClient()
  const groupQuery = useQuery({
    queryKey: ['red-packets', 'user-groups'],
    queryFn: async () => requireServerSuccess(await getGroups()),
    enabled: isAdmin,
    staleTime: 5 * 60 * 1000,
  })
  const securityKeyQuery = useQuery({
    queryKey: ['security-key', user?.id],
    queryFn: getSecurityKeyStatus,
    enabled: Boolean(user?.id),
    staleTime: 0,
  })
  const activeQuery = useQuery({
    queryKey: ['red-packets', 'active', 'display'],
    queryFn: () => getActiveRedPackets(true, true),
    refetchInterval: 30_000,
  })
  const now = Math.floor(Date.now() / 1000)
  const [titleI18n, setTitleI18n] = useState<Record<string, string>>({})
  const [descriptionI18n, setDescriptionI18n] = useState<
    Record<string, string>
  >({})
  const [totalQuota, setTotalQuota] = useState('')
  const [packetCount, setPacketCount] = useState('')
  const [template, setTemplate] = useState<RedPacketTemplate>(() => {
    if (typeof window === 'undefined') return '1'
    const saved = window.localStorage.getItem('red-packet-template')
    return saved === '2' ||
      saved === '3' ||
      saved === '4' ||
      saved === '5' ||
      saved === '6'
      ? saved
      : '1'
  })
  const [startAt, setStartAt] = useState(toLocalInputTime(now))
  const [expireAt, setExpireAt] = useState(toLocalInputTime(now + 24 * 60 * 60))
  const [minRegistrationDays, setMinRegistrationDays] = useState('')
  const [minConsumedAmount, setMinConsumedAmount] = useState('')
  const [eligibilityMode, setEligibilityMode] = useState<'any' | 'all'>('any')
  const [allowedGroups, setAllowedGroups] = useState('')
  const [selectedRecipients, setSelectedRecipients] = useState<
    RedPacketRecipient[]
  >([])
  const [blacklistUserIds, setBlacklistUserIds] = useState('')
  const [preventDuplicateIP, setPreventDuplicateIP] = useState(false)
  const [preventDuplicateDevice, setPreventDuplicateDevice] = useState(true)
  const [preventAssociatedAccounts, setPreventAssociatedAccounts] =
    useState(true)
  const [claimFailedIds, setClaimFailedIds] = useState<Set<number>>(
    () => new Set()
  )
  const [page, setPage] = useState(1)
  const [pendingPublish, setPendingPublish] =
    useState<CreateRedPacketPayload | null>(null)
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false)
  const [paymentPassword, setPaymentPassword] = useState('')
  const [transferCode, setTransferCode] = useState('')
  const [sendingTransferCode, setSendingTransferCode] = useState(false)
  const [publishError, setPublishError] = useState('')
  const [paymentError, setPaymentError] = useState('')
  const [activeTab, setActiveTab] = useState<'display' | 'manage'>('display')
  const [quickPublishOpen, setQuickPublishOpen] = useState(false)

  const claimMutation = useMutation({
    mutationFn: claimRedPacket,
    onSuccess: (response, packetId) => {
      if (!response.success) {
        setClaimFailedIds((current) => new Set(current).add(packetId))
        toast.error(t('Claim failed'))
        return
      }
      setClaimFailedIds((current) => {
        const next = new Set(current)
        next.delete(packetId)
        return next
      })
      toast.success(
        `${t('Claim succeeded')}: ${formatRedPacketQuota(response.data.quota)}`
      )
      void queryClient.invalidateQueries({ queryKey: ['red-packets'] })
    },
    onError: (_error, packetId) => {
      setClaimFailedIds((current) => new Set(current).add(packetId))
      toast.error(t('Claim failed'))
    },
  })
  const createMutation = useMutation({
    mutationFn: createRedPacket,
    onSuccess: (response) => {
      if (!response.success) {
        toast.error(t('Failed'))
        return
      }
      toast.success(t('Red packet published'))
      setPaymentDialogOpen(false)
      setPendingPublish(null)
      setPaymentPassword('')
      setPaymentError('')
      setTransferCode('')
      setQuickPublishOpen(false)
      setActiveTab('display')
      setTitleI18n({})
      setDescriptionI18n({})
      setTotalQuota('')
      setPacketCount('')
      setMinRegistrationDays('')
      setMinConsumedAmount('')
      setAllowedGroups('')
      setSelectedRecipients([])
      setBlacklistUserIds('')
      void queryClient.invalidateQueries({ queryKey: ['red-packets'] })
    },
    onError: (error) => {
      setPaymentPassword('')
      const message = getServerErrorMessage(error)
      if (message === 'incorrect security key') {
        setPaymentError(t('Incorrect payment password'))
        void securityKeyQuery.refetch()
      } else if (message.includes('locked')) {
        setPaymentError(
          t(
            'Payment password is locked for 24 hours. Check your email for the security alert.'
          )
        )
        void securityKeyQuery.refetch()
      } else if (message.includes('large red packet email verification')) {
        setPaymentError(t('Verification code is incorrect or expired.'))
      } else {
        setPaymentError(message)
      }
    },
  })
  const activePackets = useMemo(() => {
    const packets = Array.isArray(activeQuery.data?.data)
      ? [...activeQuery.data.data]
      : []
    return packets.sort((left, right) => {
      const leftTime = left.expire_at || left.start_at || left.created_at || 0
      const rightTime =
        right.expire_at || right.start_at || right.created_at || 0
      const leftEnded =
        Boolean(left.claimed) ||
        left.remaining_count <= 0 ||
        left.status === 'completed' ||
        left.status === 'expired' ||
        left.status === 'canceled' ||
        (left.expire_at > 0 && left.expire_at <= now)
      const rightEnded =
        Boolean(right.claimed) ||
        right.remaining_count <= 0 ||
        right.status === 'completed' ||
        right.status === 'expired' ||
        right.status === 'canceled' ||
        (right.expire_at > 0 && right.expire_at <= now)
      const groupOrder = Number(leftEnded) - Number(rightEnded)
      if (groupOrder !== 0) return groupOrder
      return rightTime - leftTime || right.id - left.id
    })
  }, [activeQuery.data, now])
  const totalPages = Math.max(
    1,
    Math.ceil(activePackets.length / RED_PACKET_PAGE_SIZE)
  )
  const currentPage = Math.min(page, totalPages)
  const pagedPackets = useMemo(() => {
    const start = (currentPage - 1) * RED_PACKET_PAGE_SIZE
    return activePackets.slice(start, start + RED_PACKET_PAGE_SIZE)
  }, [activePackets, currentPage])
  useEffect(() => {
    window.localStorage.setItem('red-packet-template', template)
  }, [template])

  const submit = () => {
    setPublishError('')
    setPaymentError('')
    const title = quickPublishOpen
      ? QUICK_RED_PACKET_TITLE
      : getRedPacketFormFallback(titleI18n)
    const description = quickPublishOpen
      ? (descriptionI18n.en ?? '')
      : getRedPacketFormFallback(descriptionI18n)
    const total = parseQuotaFromDollars(Number(totalQuota))
    const count = Number(packetCount)
    const registrationDays = Number(minRegistrationDays || 0)
    const consumedQuota = parseQuotaFromDollars(Number(minConsumedAmount || 0))
    const normalizedRegistrationDays =
      Number.isInteger(registrationDays) && registrationDays >= 0
        ? registrationDays
        : 0
    const normalizedConsumedQuota =
      Number.isInteger(consumedQuota) && consumedQuota >= 0 ? consumedQuota : 0
    const start = quickPublishOpen
      ? Math.floor(Date.now() / 1000)
      : fromLocalInputTime(startAt)
    const expire = quickPublishOpen
      ? start + 24 * 60 * 60
      : fromLocalInputTime(expireAt)
    const draft: CreateRedPacketPayload = {
      title: title.trim(),
      description: description.trim(),
      title_i18n: quickPublishOpen ? { en: QUICK_RED_PACKET_TITLE } : titleI18n,
      description_i18n: quickPublishOpen
        ? { en: description.trim() }
        : descriptionI18n,
      total_quota: Number.isFinite(total) ? total : 0,
      packet_count: Number.isInteger(count) && count > 0 ? count : 1,
      start_at: start,
      expire_at: expire,
      template: Number(template) as 1 | 2 | 3 | 4 | 5 | 6,
      min_registration_days: quickPublishOpen ? 0 : normalizedRegistrationDays,
      min_consumed_quota: quickPublishOpen ? 0 : normalizedConsumedQuota,
      eligibility_mode: quickPublishOpen ? 'any' : eligibilityMode,
      allowed_groups: quickPublishOpen ? '' : allowedGroups.trim(),
      whitelist_user_ids: serializeRedPacketRecipientIds(selectedRecipients),
      blacklist_user_ids: quickPublishOpen ? '' : blacklistUserIds.trim(),
      prevent_duplicate_ip: preventDuplicateIP,
      prevent_duplicate_device: preventDuplicateDevice,
      prevent_associated_accounts: preventAssociatedAccounts,
      security_key: '',
    }
    const invalidFields: string[] = []
    if (!title.trim()) invalidFields.push(t('Title'))
    if (
      !/^\d+(?:\.\d{1,2})?$/.test(totalQuota.trim()) ||
      !Number.isInteger(total) ||
      Number(totalQuota) > 1000 ||
      total < count
    ) {
      invalidFields.push(t('Amount'))
    }
    if (!Number.isInteger(count) || count < 1 || count > 200) {
      invalidFields.push(t('Packet count'))
    }
    if (!quickPublishOpen && !start) invalidFields.push(t('Start'))
    if (
      !quickPublishOpen &&
      (!expire || expire <= start || expire - start > 30 * 24 * 60 * 60)
    ) {
      invalidFields.push(t('End'))
    }
    if (
      !quickPublishOpen &&
      (!Number.isInteger(registrationDays) ||
        registrationDays < 0 ||
        registrationDays > 3650)
    ) {
      invalidFields.push(t('Minimum registration days'))
    }
    if (
      !quickPublishOpen &&
      (!Number.isInteger(consumedQuota) || consumedQuota < 0)
    ) {
      invalidFields.push(t('Minimum consumed quota'))
    }
    if (invalidFields.length > 0) {
      setPublishError(
        `${t('Please enter valid red packet settings')}: ${invalidFields.join(', ')}`
      )
      if (quickPublishOpen) return
    }
    setPendingPublish(draft)
    setPaymentDialogOpen(true)
    void securityKeyQuery.refetch()
  }

  const lockedUntil = securityKeyQuery.data?.locked_until ?? 0
  const paymentLocked = lockedUntil > Date.now() / 1000
  const attemptsRemaining = securityKeyQuery.data?.attempts_remaining
  const quickAmountIsValid =
    /^\d+(?:\.\d{1,2})?$/.test(totalQuota.trim()) && Number(totalQuota) <= 1000
  const quickCount = Number(packetCount)
  const quickTotal = parseQuotaFromDollars(Number(totalQuota))
  const quickFormValid =
    quickAmountIsValid &&
    Number.isInteger(quickCount) &&
    quickCount >= 1 &&
    quickCount <= 200 &&
    Number.isInteger(quickTotal) &&
    quickTotal >= quickCount

  if (user?.access_restricted || user?.block_red_packets) {
    return (
      <div className='bg-card m-5 rounded-lg border p-6' role='status'>
        {t(
          'Red packets are turned off for your account. Contact support if you need help.'
        )}
      </div>
    )
  }

  return (
    <>
      {paymentDialogOpen && (
        <div
          className='fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4'
          role='dialog'
          aria-modal='true'
          aria-labelledby='red-packet-payment-title'
        >
          <div className='bg-background w-full max-w-sm rounded-lg border p-6 shadow-xl'>
            <h2 id='red-packet-payment-title' className='text-lg font-semibold'>
              {t('Confirm with payment password')}
            </h2>
            {publishError && (
              <p
                role='alert'
                className='text-destructive mt-3 text-sm font-medium'
              >
                {publishError}
              </p>
            )}
            {securityKeyQuery.isError && (
              <Button
                type='button'
                size='sm'
                variant='outline'
                className='mt-3'
                onClick={() => void securityKeyQuery.refetch()}
              >
                {t('Retry')}
              </Button>
            )}
            {!securityKeyQuery.isPending &&
              !securityKeyQuery.isError &&
              !securityKeyQuery.data?.has_security_key && (
                <p className='text-muted-foreground mt-3 text-sm'>
                  {t(
                    securityKeyQuery.data?.has_email
                      ? 'Set a payment password before publishing red packets.'
                      : 'Bind an email address before setting a payment password.'
                  )}{' '}
                  <Link
                    to='/security'
                    hash='payment-password'
                    className='text-primary underline'
                  >
                    {t('Go to security settings')}
                  </Link>
                </p>
              )}
            <form
              id='red-packet-payment-form'
              onSubmit={(event) => {
                event.preventDefault()
                if (
                  pendingPublish &&
                  !publishError &&
                  !paymentLocked &&
                  securityKeyQuery.data?.has_security_key &&
                  !createMutation.isPending
                ) {
                  createMutation.mutate({
                    ...pendingPublish,
                    security_key: paymentPassword,
                    verification_code: transferCode,
                  })
                }
              }}
              className='mt-4 space-y-4'
            >
              <div className='space-y-2'>
                <Label htmlFor='red-packet-payment-password'>
                  {t('Payment password')}
                </Label>
                <Input
                  id='red-packet-payment-password'
                  type='password'
                  autoComplete='off'
                  minLength={6}
                  maxLength={10}
                  required
                  autoFocus
                  disabled={paymentLocked}
                  aria-invalid={Boolean(paymentError)}
                  aria-describedby={
                    paymentError ||
                    paymentLocked ||
                    (typeof attemptsRemaining === 'number' &&
                      attemptsRemaining < 5)
                      ? 'red-packet-payment-feedback'
                      : undefined
                  }
                  value={paymentPassword}
                  onChange={(event) => {
                    setPaymentPassword(event.target.value)
                    setPaymentError('')
                  }}
                  onCopy={(event) => event.preventDefault()}
                  onCut={(event) => event.preventDefault()}
                  onPaste={(event) => event.preventDefault()}
                  onContextMenu={(event) => event.preventDefault()}
                />
                {(paymentError ||
                  paymentLocked ||
                  (typeof attemptsRemaining === 'number' &&
                    attemptsRemaining < 5)) && (
                  <div
                    id='red-packet-payment-feedback'
                    role='alert'
                    className='border-destructive/30 bg-destructive/5 text-destructive space-y-1 rounded-md border px-3 py-2 text-sm'
                  >
                    {paymentError && <p>{paymentError}</p>}
                    {paymentLocked && (
                      <p>
                        {t(
                          'Payment password locked until {{time}}. It cannot be reset during this period.',
                          {
                            time: new Date(lockedUntil * 1000).toLocaleString(),
                          }
                        )}
                      </p>
                    )}
                    {!paymentLocked &&
                      typeof attemptsRemaining === 'number' &&
                      attemptsRemaining < 5 && (
                        <p>
                          {t(
                            '{{count}} attempts remaining before a 24-hour lock.',
                            { count: attemptsRemaining }
                          )}
                        </p>
                      )}
                  </div>
                )}
                {!paymentLocked && securityKeyQuery.data?.has_security_key && (
                  <Link
                    to='/security'
                    hash='payment-password'
                    className='text-primary inline-block text-sm underline'
                  >
                    {t('Forgot payment password')}
                  </Link>
                )}
              </div>
              {pendingPublish &&
                pendingPublish.total_quota > parseQuotaFromDollars(50) && (
                  <div className='space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3'>
                    <p className='text-sm font-medium'>
                      {t('Large wallet balance transfer')}
                    </p>
                    <p className='text-muted-foreground text-xs'>
                      {t(
                        'You are sending more than $50 from your wallet balance. Email verification is required before this transfer can be completed.'
                      )}
                    </p>
                    <Label htmlFor='red-packet-transfer-code'>
                      {t('Email verification code')}
                    </Label>
                    <div className='flex gap-2'>
                      <Input
                        id='red-packet-transfer-code'
                        value={transferCode}
                        onChange={(event) =>
                          setTransferCode(
                            event.target.value.replaceAll(/\D/g, '').slice(0, 6)
                          )
                        }
                        inputMode='numeric'
                        autoComplete='one-time-code'
                      />
                      <Button
                        type='button'
                        variant='outline'
                        disabled={sendingTransferCode}
                        onClick={async () => {
                          setSendingTransferCode(true)
                          try {
                            await sendRedPacketVerificationCode(
                              pendingPublish.total_quota
                            )
                            toast.success(
                              t(
                                'Verification code sent! Please check your email.'
                              )
                            )
                          } catch (error) {
                            toast.error(getServerErrorMessage(error))
                          } finally {
                            setSendingTransferCode(false)
                          }
                        }}
                      >
                        {t('Send code')}
                      </Button>
                    </div>
                  </div>
                )}
              <div className='flex justify-end gap-2'>
                <Button
                  type='button'
                  variant='outline'
                  onClick={() => {
                    setPaymentDialogOpen(false)
                    setPendingPublish(null)
                    setPaymentPassword('')
                    setPaymentError('')
                    setTransferCode('')
                  }}
                >
                  {t('Cancel')}
                </Button>
                <Button
                  type='submit'
                  disabled={
                    createMutation.isPending ||
                    Boolean(publishError) ||
                    paymentLocked ||
                    !securityKeyQuery.data?.has_security_key ||
                    paymentPassword.length < 6 ||
                    (Boolean(
                      pendingPublish &&
                      pendingPublish.total_quota > parseQuotaFromDollars(50)
                    ) &&
                      transferCode.length !== 6)
                  }
                >
                  {t('Publish Red Packet')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Red Packets')}</SectionPageLayout.Title>
        <SectionPageLayout.Description>
          {t(
            'Claim active holiday wallet red packets. Each account can claim once per packet.'
          )}
        </SectionPageLayout.Description>
        <SectionPageLayout.Content>
          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              if (value === 'display') setQuickPublishOpen(false)
              setActiveTab(value as 'display' | 'manage')
            }}
            className='space-y-4'
          >
            <TabsList>
              <TabsTrigger value='display'>
                <Gift className='size-4' />
                {t('Red Packets')}
              </TabsTrigger>
              {isAdmin && (
                <TabsTrigger
                  value='manage'
                  onClick={() => setQuickPublishOpen(false)}
                >
                  <Plus className='size-4' />
                  {t('Publish Red Packet')}
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent
              value='manage'
              keepMounted
              {...(quickPublishOpen ? { hidden: false, inert: false } : {})}
              role={quickPublishOpen ? 'dialog' : undefined}
              aria-modal={quickPublishOpen ? true : undefined}
              aria-labelledby='red-packet-publish-title'
              className={
                quickPublishOpen
                  ? 'fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/60 p-4'
                  : 'space-y-6'
              }
            >
              <Card
                className={
                  quickPublishOpen
                    ? 'w-[90%] max-w-[400px] gap-0 overflow-hidden rounded-xl border-0 bg-[#f1f1f1] p-0 pb-5 text-[#333] shadow-[0_5px_25px_rgba(0,0,0,0.2)] ring-0'
                    : 'w-full max-w-2xl'
                }
              >
                <CardHeader
                  className={
                    quickPublishOpen
                      ? 'text-foreground relative flex h-[50px] flex-row items-center justify-center bg-[#f1f1f1] px-5 py-0'
                      : 'flex flex-row items-center justify-between gap-3'
                  }
                >
                  <CardTitle
                    id='red-packet-publish-title'
                    className={
                      quickPublishOpen
                        ? 'text-[17px] font-medium'
                        : 'flex items-center gap-2 text-lg'
                    }
                  >
                    {!quickPublishOpen && <Plus className='size-5' />}
                    {t('Publish Red Packet')}
                  </CardTitle>
                  {quickPublishOpen && (
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon'
                      className='text-foreground hover:text-foreground absolute left-[15px] size-[30px] justify-start p-0 hover:bg-transparent'
                      aria-label={t('Close')}
                      onClick={() => {
                        setQuickPublishOpen(false)
                        setActiveTab('display')
                      }}
                    >
                      <X className='size-6' />
                    </Button>
                  )}
                  {!quickPublishOpen && (
                    <Select
                      value={template}
                      onValueChange={(value) =>
                        setTemplate((value as RedPacketTemplate) || '1')
                      }
                    >
                      <SelectTrigger
                        className='w-32'
                        aria-label={t('Template')}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value='1'>{t('Template')} 1</SelectItem>
                        <SelectItem value='2'>{t('Template')} 2</SelectItem>
                        <SelectItem value='3'>{t('Template')} 3</SelectItem>
                        <SelectItem value='4'>{t('Template')} 4</SelectItem>
                        <SelectItem value='5'>{t('Template')} 5</SelectItem>
                        <SelectItem value='6'>{t('Template')} 6</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </CardHeader>
                <CardContent
                  className={
                    quickPublishOpen
                      ? 'max-h-[calc(100dvh-5rem)] overflow-y-auto p-0'
                      : 'grid gap-4 sm:grid-cols-2'
                  }
                >
                  {quickPublishOpen ? (
                    <>
                      <div className='mx-5 my-2.5 overflow-hidden rounded-lg bg-white px-[15px]'>
                        <div className='flex h-[50px] items-center gap-2 border-b border-[#f5f5f5]'>
                          <Label
                            htmlFor='quick-red-packet-count'
                            className='w-20 shrink-0 text-base font-normal'
                          >
                            {t('Packet count')}
                          </Label>
                          <Input
                            id='quick-red-packet-count'
                            type='number'
                            min='1'
                            max='200'
                            value={packetCount}
                            onChange={(event) =>
                              setPacketCount(event.target.value)
                            }
                            placeholder={t('Packet count')}
                            className='h-10 min-w-0 flex-1 border-0 bg-transparent px-0 text-right text-base text-[#333] shadow-none focus-visible:ring-0'
                          />
                          <span className='w-7 shrink-0 text-left text-base text-[#333]'>
                            {t('Packets')}
                          </span>
                        </div>
                        <div className='flex h-[50px] items-center gap-2'>
                          <Label
                            htmlFor='quick-red-packet-amount'
                            className='w-20 shrink-0 text-base font-normal'
                          >
                            {t('Amount')}
                          </Label>
                          <Input
                            id='quick-red-packet-amount'
                            type='number'
                            min='0'
                            max='1000'
                            step='0.01'
                            value={totalQuota}
                            onChange={(event) =>
                              setTotalQuota(event.target.value)
                            }
                            placeholder='0.00'
                            className='h-10 min-w-0 flex-1 border-0 bg-transparent px-0 text-right text-base text-[#333] shadow-none focus-visible:ring-0'
                          />
                          <span className='w-7 shrink-0 text-left text-base text-[#333]'>
                            $
                          </span>
                        </div>
                      </div>
                      <div className='mx-5 my-2.5 rounded-lg bg-white p-[15px]'>
                        <Label
                          htmlFor='quick-red-packet-message'
                          className='sr-only'
                        >
                          {t('Message')}
                        </Label>
                        <Textarea
                          id='quick-red-packet-message'
                          value={descriptionI18n.en ?? ''}
                          onChange={(event) =>
                            setDescriptionI18n((current) => ({
                              ...current,
                              en: event.target.value,
                            }))
                          }
                          placeholder={t('Leave a message')}
                          maxLength={2000}
                          rows={2}
                          className='h-10 min-h-10 resize-none border-0 bg-transparent p-0 text-base text-[#333] shadow-none focus-visible:ring-0'
                        />
                      </div>
                      <div className='mx-5 my-2.5 rounded-lg bg-white p-[15px] text-left'>
                        <Label className='mb-1 block text-base font-normal'>
                          {t('Specified recipients')}
                        </Label>
                        <p className='mb-2 text-xs text-[#888]'>
                          {t(
                            'Only selected users can claim this red packet. Leave empty for all users.'
                          )}
                        </p>
                        <RedPacketUserSelector
                          selected={selectedRecipients}
                          onChange={setSelectedRecipients}
                        />
                      </div>
                      <div className='space-y-[15px] text-center'>
                        <p className='my-[25px] text-[40px] leading-none font-bold tracking-normal'>
                          {formatRedPacketQuota(
                            Number.isFinite(quickTotal) ? quickTotal : 0
                          )}
                        </p>
                        <Button
                          type='button'
                          disabled={!quickFormValid}
                          className='mx-5 h-12 w-[calc(100%-2.5rem)] rounded-lg bg-[#d85940] text-[17px] font-bold text-white opacity-50 hover:bg-[#d85940] enabled:opacity-100 enabled:hover:bg-[#c64d40] disabled:cursor-not-allowed disabled:opacity-50'
                          onClick={submit}
                        >
                          {t('Publish Red Packet')}
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className='space-y-3 sm:col-span-2'>
                      <div>
                        <Label>
                          {t('Title')} / {t('Description')}
                        </Label>
                        <p className='text-muted-foreground mt-1 text-xs'>
                          {t(
                            'Chinese and Traditional Chinese use the Chinese content; other languages use the English content.'
                          )}
                        </p>
                      </div>
                      <div className='grid gap-4 sm:grid-cols-2'>
                        {RED_PACKET_CONTENT_LANGUAGES.map((language) => (
                          <div
                            key={language.key}
                            className='border-border/60 space-y-3 rounded-md border p-3'
                          >
                            <Label>{t(language.contentLabel)}</Label>
                            <Input
                              value={titleI18n[language.key] ?? ''}
                              onChange={(event) =>
                                setTitleI18n((current) => ({
                                  ...current,
                                  [language.key]: event.target.value,
                                }))
                              }
                              maxLength={200}
                              aria-label={t(language.titleLabel)}
                              placeholder={t(language.titleLabel)}
                            />
                            <Textarea
                              value={descriptionI18n[language.key] ?? ''}
                              onChange={(event) =>
                                setDescriptionI18n((current) => ({
                                  ...current,
                                  [language.key]: event.target.value,
                                }))
                              }
                              maxLength={2000}
                              rows={3}
                              aria-label={t(language.descriptionLabel)}
                              placeholder={`${t(language.descriptionLabel)} (${t('Optional')})`}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {!quickPublishOpen && (
                    <>
                      <div className='space-y-2'>
                        <Label>{t('Amount')}</Label>
                        <Input
                          type='number'
                          min='0'
                          max='1000'
                          step='0.01'
                          value={totalQuota}
                          onChange={(e) => setTotalQuota(e.target.value)}
                        />
                      </div>
                      <div className='space-y-2'>
                        <Label>{t('Packet count')}</Label>
                        <Input
                          type='number'
                          min='1'
                          max='200'
                          value={packetCount}
                          onChange={(e) => setPacketCount(e.target.value)}
                        />
                      </div>
                      <div className='space-y-2'>
                        <Label>{t('Start')}</Label>
                        <Input
                          type='datetime-local'
                          value={startAt}
                          onChange={(e) => setStartAt(e.target.value)}
                        />
                      </div>
                      <div className='space-y-2'>
                        <Label>{t('End')}</Label>
                        <Input
                          type='datetime-local'
                          value={expireAt}
                          onChange={(e) => setExpireAt(e.target.value)}
                        />
                      </div>
                      <div className='border-border/60 bg-card space-y-3 rounded-lg border p-4 sm:col-span-2'>
                        <div className='flex items-center justify-between gap-3'>
                          <div>
                            <Label>{t('Eligibility requirements')}</Label>
                            <p className='text-muted-foreground mt-1 text-xs'>
                              {t(
                                'Leave all eligibility fields empty to allow everyone.'
                              )}
                            </p>
                          </div>
                          <Select
                            value={eligibilityMode}
                            onValueChange={(value) =>
                              setEligibilityMode(value as 'any' | 'all')
                            }
                          >
                            <SelectTrigger
                              className='w-44'
                              aria-label={t('Eligibility mode')}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value='any'>
                                {t('Any Match (OR)')}
                              </SelectItem>
                              <SelectItem value='all'>
                                {t('All Must Match (AND)')}
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className='grid gap-3 sm:grid-cols-2'>
                          <div className='space-y-2'>
                            <Label>{t('Minimum registration days')}</Label>
                            <Input
                              type='number'
                              min='0'
                              max='3650'
                              value={minRegistrationDays}
                              onChange={(e) =>
                                setMinRegistrationDays(e.target.value)
                              }
                              placeholder='0'
                            />
                          </div>
                          <div className='space-y-2'>
                            <Label>{t('Minimum consumed quota')}</Label>
                            <Input
                              type='number'
                              min='0'
                              max='1000000'
                              step='0.01'
                              value={minConsumedAmount}
                              onChange={(e) =>
                                setMinConsumedAmount(e.target.value)
                              }
                              placeholder='0'
                            />
                          </div>
                          <div className='space-y-2'>
                            <Label>{t('Allowed user groups')}</Label>
                            <Select
                              value={allowedGroups || '__all__'}
                              onValueChange={(value) =>
                                setAllowedGroups(
                                  !value || value === '__all__' ? '' : value
                                )
                              }
                            >
                              <SelectTrigger
                                aria-label={t('Allowed user groups')}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value='__all__'>
                                  {t('All groups')}
                                </SelectItem>
                                {(groupQuery.data?.data ?? []).map((group) => (
                                  <SelectItem key={group} value={group}>
                                    {group}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className='space-y-2'>
                            <div>
                              <Label>{t('Specified recipients')}</Label>
                              <p className='text-muted-foreground mt-1 text-xs'>
                                {t(
                                  'Only selected users can claim this red packet. Leave empty for all users.'
                                )}
                              </p>
                            </div>
                            <RedPacketUserSelector
                              selected={selectedRecipients}
                              onChange={setSelectedRecipients}
                            />
                          </div>
                          <div className='space-y-2 sm:col-span-2'>
                            <Label>{t('Blacklist user IDs')}</Label>
                            <Input
                              value={blacklistUserIds}
                              onChange={(e) =>
                                setBlacklistUserIds(e.target.value)
                              }
                              placeholder={t('Comma-separated user IDs')}
                            />
                          </div>
                        </div>
                        <div className='grid gap-3 sm:grid-cols-3'>
                          <label className='flex items-center justify-between gap-3 text-sm'>
                            <span>{t('Block duplicate IP claims')}</span>
                            <Switch
                              checked={preventDuplicateIP}
                              onCheckedChange={setPreventDuplicateIP}
                            />
                          </label>
                          <label className='flex items-center justify-between gap-3 text-sm'>
                            <span>{t('Block duplicate device claims')}</span>
                            <Switch
                              checked={preventDuplicateDevice}
                              onCheckedChange={setPreventDuplicateDevice}
                            />
                          </label>
                          <label className='flex items-center justify-between gap-3 text-sm'>
                            <span>{t('Block associated accounts')}</span>
                            <Switch
                              checked={preventAssociatedAccounts}
                              onCheckedChange={setPreventAssociatedAccounts}
                            />
                          </label>
                        </div>
                      </div>
                    </>
                  )}
                  {!quickPublishOpen && (
                    <div className='space-y-2 sm:col-span-2'>
                      {publishError && (
                        <p
                          role='alert'
                          className='text-destructive text-sm font-medium'
                        >
                          {publishError}
                        </p>
                      )}
                      {securityKeyQuery.isError && (
                        <Button
                          type='button'
                          size='sm'
                          variant='outline'
                          onClick={() => void securityKeyQuery.refetch()}
                        >
                          {t('Retry')}
                        </Button>
                      )}
                      {!securityKeyQuery.isPending &&
                        !securityKeyQuery.isError &&
                        !securityKeyQuery.data?.has_security_key && (
                          <p className='text-muted-foreground text-sm'>
                            {t(
                              securityKeyQuery.data?.has_email
                                ? 'Set a payment password before publishing red packets.'
                                : 'Bind an email address before setting a payment password.'
                            )}{' '}
                            <Link
                              to='/security'
                              hash='payment-password'
                              className='text-primary underline'
                            >
                              {t('Go to security settings')}
                            </Link>
                          </p>
                        )}
                      <Button type='button' onClick={submit}>
                        <Gift className='size-4' />
                        {t('Publish Red Packet')}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value='display' className='space-y-6'>
              <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
                {activePackets.length === 0 && (
                  <p className='text-muted-foreground text-sm'>
                    {t('No active red packets')}
                  </p>
                )}
                {pagedPackets.map((packet) => {
                  const packetTheme =
                    redPacketThemes[packet.template ?? 1] ??
                    redPacketThemes['1']
                  const displayTitle = getLocalizedRedPacketText(
                    packet.title_i18n,
                    packet.title,
                    i18n.resolvedLanguage || i18n.language
                  )
                  const displayDescription = getLocalizedRedPacketText(
                    packet.description_i18n,
                    packet.description,
                    i18n.resolvedLanguage || i18n.language
                  )
                  const requirements = eligibilityRequirements(packet, t)
                  const eligibilityReasons = (packet.eligibility_reasons ?? [])
                    .filter(
                      (reason) =>
                        reason !== 'this device already claimed' &&
                        reason !== 'an associated account already claimed'
                    )
                    .map((reason) => localizeEligibilityReason(reason, t))
                  const hasEligibilityInfo =
                    requirements.length > 0 || eligibilityReasons.length > 0
                  return (
                    <div
                      key={packet.id}
                      className={`relative h-full overflow-hidden rounded-xl border ${packetTheme.card} shadow-[0_8px_22px_rgba(108,11,25,0.18)]`}
                    >
                      <div
                        className={`pointer-events-none absolute -top-12 -right-12 size-32 rounded-full border-[12px] ${packetTheme.decor}`}
                      />
                      <div
                        className={`pointer-events-none absolute -bottom-14 -left-10 size-36 rounded-full border-[14px] ${packetTheme.decor}`}
                      />
                      <div
                        className={`relative z-10 flex h-full flex-col ${packetTheme.layout}`}
                      >
                        <div className='flex items-start justify-between gap-3'>
                          <div className='min-w-0'>
                            <div
                              className={`flex items-center gap-2 text-xs font-semibold tracking-[0.16em] uppercase ${packetTheme.label}`}
                            >
                              <Gift className='size-4' />
                              {t('Red Packets')}
                            </div>
                            <h3 className='mt-1 truncate text-lg font-bold'>
                              {displayTitle}
                            </h3>
                            {displayDescription ? (
                              <p className='mt-1 line-clamp-1 text-xs leading-5 text-white/70'>
                                {displayDescription}
                              </p>
                            ) : (
                              <div className='mt-1 h-5' aria-hidden='true' />
                            )}
                          </div>
                          <div className='flex shrink-0 items-center gap-1'>
                            {hasEligibilityInfo && (
                              <Popover>
                                <PopoverTrigger
                                  render={
                                    <Button
                                      type='button'
                                      variant='ghost'
                                      size='icon-sm'
                                      className={`text-white/75 hover:bg-white/10 hover:text-white ${packetTheme.label}`}
                                      aria-label={t('Eligibility requirements')}
                                    />
                                  }
                                >
                                  <Info className='size-4' aria-hidden='true' />
                                </PopoverTrigger>
                                <PopoverContent
                                  align='end'
                                  className='w-72 border-white/20 bg-[#241018] text-white'
                                >
                                  <div className='space-y-2 text-xs'>
                                    <p className='font-semibold text-[#ffe8a4]'>
                                      {t('Eligibility requirements')}
                                    </p>
                                    {requirements.map((requirement) => (
                                      <p
                                        key={requirement}
                                        className='text-white/80'
                                      >
                                        {requirement}
                                      </p>
                                    ))}
                                    {packet.eligible === false &&
                                      eligibilityReasons.length > 0 && (
                                        <div className='border-t border-white/15 pt-2 text-red-100'>
                                          <p className='font-semibold'>
                                            {t('Not eligible')}
                                          </p>
                                          {eligibilityReasons.map((reason) => (
                                            <p key={reason} className='mt-1'>
                                              {reason}
                                            </p>
                                          ))}
                                        </div>
                                      )}
                                  </div>
                                </PopoverContent>
                              </Popover>
                            )}
                            {!packet.claimed && (
                              <Badge className={packetTheme.badge}>
                                {statusLabel(packet, t)}
                              </Badge>
                            )}
                          </div>
                        </div>
                        <div className='flex items-center justify-between border-y border-white/15 py-2'>
                          <div>
                            <p className='text-xs text-white/65'>
                              {t('Remaining')}
                            </p>
                            <p
                              className={`mt-0.5 text-xl font-black tracking-tight ${packetTheme.amount}`}
                            >
                              {formatRedPacketQuota(packet.remaining_quota)}
                            </p>
                          </div>
                          <div
                            className={`flex items-center gap-2 text-sm text-white/80 ${packetTheme.label}`}
                          >
                            {getUserAvatarUrl(packet.created_by) ? (
                              <img
                                alt=''
                                className='size-6 rounded-full border border-white/30'
                                src={getUserAvatarUrl(packet.created_by)}
                              />
                            ) : (
                              <UserRound className='size-4' />
                            )}
                            {packet.sender_name || t('Admin')}
                          </div>
                        </div>
                        <div className='grid grid-cols-2 gap-2 text-xs text-white/70'>
                          <div
                            className={`flex items-center gap-2 ${packetTheme.label}`}
                          >
                            <Users className='size-4' />
                            {t('Remaining')} {packet.remaining_count}/
                            {packet.packet_count}
                          </div>
                          <div
                            className={`flex items-center justify-end gap-2 text-right ${packetTheme.label}`}
                          >
                            <Clock className='size-4' />
                            {new Date(packet.expire_at * 1000).toLocaleString()}
                          </div>
                        </div>
                        <div className='!mt-auto space-y-2'>
                          {claimFailedIds.has(packet.id) && !packet.claimed && (
                            <div className='rounded-md border border-red-200/35 bg-red-950/20 px-2.5 py-2 text-center text-xs font-semibold text-red-100'>
                              {t('Claim failed')}
                            </div>
                          )}
                          {packet.claimed && (
                            <div
                              className={`rounded-md border px-2.5 py-2 text-center text-sm font-semibold ${packetTheme.claimed}`}
                            >
                              {t('Received')}:{' '}
                              {formatRedPacketQuota(packet.claimed_quota ?? 0)}
                            </div>
                          )}
                          {!packet.claimed &&
                            packet.eligible !== false &&
                            packet.status === 'active' &&
                            packet.remaining_count > 0 && (
                              <Button
                                className={`h-9 w-full rounded-md border font-bold ${packetTheme.button}`}
                                onClick={() => claimMutation.mutate(packet.id)}
                                disabled={claimMutation.isPending}
                              >
                                <Gift className='size-4' />
                                {t('Claim')}
                              </Button>
                            )}
                          {!packet.claimed &&
                            (packet.eligible === false ||
                              !(
                                packet.status === 'active' &&
                                packet.remaining_count > 0
                              )) && (
                              <div
                                className={`rounded-md border px-2.5 py-2 text-center text-sm font-semibold ${packetTheme.claimed}`}
                              >
                                {packet.eligible === false
                                  ? t('Not eligible')
                                  : statusLabel(packet, t)}
                              </div>
                            )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {!quickPublishOpen && (
                <div className='pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4'>
                  <Button
                    type='button'
                    className='pointer-events-auto h-12 rounded-full bg-[#c92135] px-6 text-base font-bold text-white shadow-[0_10px_28px_rgba(145,15,35,0.35)] hover:bg-[#aa1c2d]'
                    onClick={() => {
                      setPublishError('')
                      setPaymentError('')
                      setTitleI18n({})
                      setDescriptionI18n({})
                      setTotalQuota('')
                      setPacketCount('')
                      setSelectedRecipients([])
                      setQuickPublishOpen(true)
                    }}
                  >
                    <Gift className='size-5' />
                    {t('Publish Red Packet')}
                  </Button>
                </div>
              )}

              {totalPages > 1 && (
                <div className='text-muted-foreground flex flex-col items-center justify-between gap-3 border-t px-4 py-3 text-sm sm:flex-row'>
                  <p>
                    {t('Page {{current}} of {{total}}', {
                      current: currentPage,
                      total: totalPages,
                    })}
                  </p>
                  <div className='flex items-center gap-2'>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      onClick={() =>
                        setPage((current) => Math.max(1, current - 1))
                      }
                      disabled={currentPage <= 1}
                      className='gap-1.5'
                    >
                      <ChevronLeft className='size-4' />
                      {t('Previous page')}
                    </Button>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      onClick={() =>
                        setPage((current) => Math.min(totalPages, current + 1))
                      }
                      disabled={currentPage >= totalPages}
                      className='gap-1.5'
                    >
                      {t('Next page')}
                      <ChevronRight className='size-4' />
                    </Button>
                  </div>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    </>
  )
}
