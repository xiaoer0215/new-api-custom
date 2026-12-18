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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import type { Option } from '@/components/multi-select'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { searchUsers } from '@/features/users/api'
import { handleServerError } from '@/lib/handle-server-error'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'

import {
  getWhitelistEntries,
  getWhitelistRules,
  mutateWhitelist,
  paymentAmountToCents,
  paymentCentsToAmount,
  type WhitelistEntry,
  type WhitelistRule,
} from './payment-whitelist-api'

const selectClass =
  'border-input bg-background h-9 w-full rounded-md border px-3 text-sm'
const queryKey = ['payment-whitelist']
const reviewColors = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
  revoked: 'warning',
} as const

export function PaymentWhitelist(props: { methodOptions: Option[] }) {
  const { t } = useTranslation()
  const id = useId()
  const client = useQueryClient()
  const lock = useRef(false)
  const [status, setStatus] = useState('pending')
  const [userFilter, setUserFilter] = useState('')
  const [activeFilter, setActiveFilter] = useState('')
  const [page, setPage] = useState(1)
  const [rule, setRule] = useState<WhitelistRule | null>(null)
  const [method, setMethod] = useState('')
  const [mode, setMode] = useState<'cumulative' | 'single'>('cumulative')
  const [currency, setCurrency] = useState('USD')
  const [amount, setAmount] = useState('')
  const [keyword, setKeyword] = useState('')
  const [search, setSearch] = useState('')
  const [userID, setUserID] = useState('')
  const [manualMethod, setManualMethod] = useState('')
  const [reason, setReason] = useState('')
  const [review, setReview] = useState<{
    entry: WhitelistEntry
    action: 'approve' | 'reject' | 'revoke'
  } | null>(null)
  const [reviewReason, setReviewReason] = useState('')
  const [validation, setValidation] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(keyword.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [keyword])
  const rules = useQuery({
    queryKey: [...queryKey, 'rules'],
    queryFn: getWhitelistRules,
  })
  const entries = useQuery({
    queryKey: [...queryKey, 'entries', status, activeFilter, page],
    queryFn: () => getWhitelistEntries(status, activeFilter, page),
  })
  const users = useQuery({
    queryKey: [...queryKey, 'users', search],
    queryFn: async () =>
      requireServerSuccess(
        await searchUsers({ keyword: search, p: 1, page_size: 20 })
      ).data?.items ?? [],
    enabled: search.length > 0,
  })
  const mutation = useMutation({
    mutationFn: (input: { path: string; body: unknown }) =>
      mutateWhitelist(input.path, input.body),
    onSuccess: async () => {
      toast.success(t('Saved successfully'))
      await client.invalidateQueries({ queryKey })
    },
    onError: (error) => handleServerError(error),
  })
  const run = async (path: string, body: unknown, onSuccess?: () => void) => {
    if (lock.current) return
    lock.current = true
    setValidation('')
    try {
      await mutation.mutateAsync({ path, body })
      onSuccess?.()
    } catch {
      // The mutation error remains visible and uses the shared error handler.
    } finally {
      lock.current = false
    }
  }
  const busy = mutation.isPending
  const statusLabels = {
    pending: t('Pending review'),
    approved: t('Approved'),
    rejected: t('Rejected'),
    revoked: t('Revoked'),
  }
  const methodLabel = (value: string) =>
    props.methodOptions.find((option) => option.value === value)?.label ?? value
  const startRule = (value: WhitelistRule | null) => {
    setRule(value)
    setMethod(value?.payment_method ?? '')
    setMode(value?.mode ?? 'cumulative')
    setCurrency(value?.currency ?? 'USD')
    setAmount(value ? paymentCentsToAmount(value.threshold_cents) : '')
    setValidation('')
  }
  const saveRule = () => {
    const cents = paymentAmountToCents(amount)
    if (!method || cents === null || !/^[A-Z]{3}$/.test(currency)) {
      setValidation(
        t(
          'Select a payment method, enter a three-letter currency and a positive amount with up to two decimal places.'
        )
      )
      return
    }
    void run(
      'rules',
      {
        id: rule?.id,
        payment_method: method,
        mode,
        currency,
        threshold_cents: cents,
        enabled: rule?.enabled ?? true,
      },
      () => startRule(null)
    )
  }
  const addManual = () => {
    if (
      !/^[1-9]\d*$/.test(userID) ||
      !Number.isSafeInteger(Number(userID)) ||
      !manualMethod
    ) {
      setValidation(t('Select a user and a payment method.'))
      return
    }
    void run(
      'manual',
      {
        user_id: Number(userID),
        payment_method: manualMethod,
        reason: reason.trim(),
      },
      () => {
        setUserID('')
        setReason('')
        setStatus('approved')
        setPage(1)
        setActiveFilter('')
        setUserFilter('')
        setReview(null)
      }
    )
  }

  return (
    <section
      className='space-y-4 rounded-md border p-4'
      aria-labelledby={`${id}-title`}
      onKeyDown={(event) => {
        // These independently saved controls live inside the payment settings form.
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault()
        }
      }}
    >
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div className='space-y-1'>
          <h3 id={`${id}-title`} className='font-medium'>
            {t('Payment ID range whitelist')}
          </h3>
          <p className='text-muted-foreground text-sm'>
            {t(
              'Whitelist approval bypasses only the user ID range. Per-user restrictions and disabled payment channels still apply.'
            )}
          </p>
        </div>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={busy}
          onClick={() => void run('scan', {})}
        >
          {t('Refresh eligibility checks')}
        </Button>
      </div>
      <p className='text-muted-foreground text-xs'>
        {t(
          'Only successful recharge payments count toward eligibility; subscription purchases are excluded.'
        )}
      </p>
      <p className='text-muted-foreground text-xs'>
        {t(
          'Eligibility uses successful paid amounts in the original currency, minus refunds. Orders with unknown currency are excluded. Refresh to check historical orders; qualifying users await approval.'
        )}
      </p>
      {(validation || mutation.isError || rules.isError || entries.isError) && (
        <p role='alert' className='text-destructive text-sm'>
          {validation ||
            getServerErrorMessage(
              mutation.error ?? rules.error ?? entries.error
            )}
        </p>
      )}
      {(rules.isError || entries.isError) && (
        <Button
          type='button'
          variant='outline'
          onClick={() => void client.invalidateQueries({ queryKey })}
        >
          {t('Retry')}
        </Button>
      )}

      <div className='space-y-3 border-t pt-4'>
        <h4 className='text-sm font-medium'>{t('Eligibility rules')}</h4>
        <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
          <label className='space-y-1 text-sm'>
            <span>{t('Payment method')}</span>
            <select
              className={selectClass}
              aria-label={t('Rule payment method')}
              value={method}
              disabled={busy}
              onChange={(event) => setMethod(event.target.value)}
            >
              <option value=''>{t('Select items...')}</option>
              {!props.methodOptions.some((option) => option.value === method) &&
                method && <option value={method}>{method}</option>}
              {props.methodOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className='space-y-1 text-sm'>
            <span>{t('Qualification mode')}</span>
            <select
              className={selectClass}
              value={mode}
              disabled={busy}
              onChange={(event) =>
                setMode(event.target.value as 'cumulative' | 'single')
              }
            >
              <option value='cumulative'>
                {t('Cumulative successful payments')}
              </option>
              <option value='single'>{t('Single successful payment')}</option>
            </select>
          </label>
          <label className='space-y-1 text-sm'>
            <span>{t('Original payment currency')}</span>
            <Input
              value={currency}
              maxLength={3}
              disabled={busy}
              onChange={(event) =>
                setCurrency(event.target.value.toUpperCase())
              }
            />
          </label>
          <label className='space-y-1 text-sm'>
            <span>{t('Paid amount threshold')}</span>
            <Input
              inputMode='decimal'
              value={amount}
              disabled={busy}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
        </div>
        <div className='flex gap-2'>
          <Button
            type='button'
            size='sm'
            disabled={busy || rules.isLoading || rules.isError}
            onClick={saveRule}
          >
            {rule ? t('Save rule') : t('Add rule')}
          </Button>
          {rule && (
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={busy}
              onClick={() => startRule(null)}
            >
              {t('Cancel')}
            </Button>
          )}
        </div>
        {rules.isLoading && (
          <p role='status' className='text-sm'>
            {t('Loading...')}
          </p>
        )}
        {rules.data?.length === 0 && (
          <p className='text-muted-foreground text-sm'>
            {t('No eligibility rules')}
          </p>
        )}
        {rules.data?.map((item) => (
          <div
            key={item.id}
            className='flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm'
          >
            <div className='min-w-0 break-words'>
              {methodLabel(item.payment_method)} ·{' '}
              {item.mode === 'single'
                ? t('Single successful payment')
                : t('Cumulative successful payments')}{' '}
              · {item.currency} {paymentCentsToAmount(item.threshold_cents)}{' '}
              <span className='ml-2 rounded border px-1.5 py-0.5 text-xs'>
                {item.enabled ? t('Enabled') : t('Disabled')}
              </span>
            </div>
            <div className='flex gap-2'>
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={busy}
                onClick={() => startRule(item)}
              >
                {t('Edit')}
              </Button>
              <Button
                tone={item.enabled ? 'warning' : 'success'}
                type='button'
                variant='outline'
                size='sm'
                disabled={busy}
                onClick={() =>
                  void run('rules', { ...item, enabled: !item.enabled })
                }
              >
                {item.enabled ? t('Disable') : t('Enable')}
              </Button>
            </div>
          </div>
        ))}
      </div>

      <div className='space-y-3 border-t pt-4'>
        <h4 className='text-sm font-medium'>
          {t('Manually whitelist a user')}
        </h4>
        <div className='grid gap-3 sm:grid-cols-2'>
          <label className='space-y-1 text-sm'>
            <span>{t('Search users by ID, username, or email')}</span>
            <Input
              value={keyword}
              disabled={busy}
              onChange={(event) => setKeyword(event.target.value)}
            />
          </label>
          <label className='space-y-1 text-sm'>
            <span>{t('User ID')}</span>
            <Input
              inputMode='numeric'
              value={userID}
              disabled={busy}
              onChange={(event) => setUserID(event.target.value)}
            />
          </label>
        </div>
        {users.isFetching && (
          <p role='status' className='text-sm'>
            {t('Loading...')}
          </p>
        )}
        {users.isError && (
          <p role='alert' className='text-destructive text-sm'>
            {getServerErrorMessage(users.error)}
          </p>
        )}
        {search && users.data?.length === 0 && (
          <p className='text-muted-foreground text-sm'>
            {t('No matching items')}
          </p>
        )}
        {(users.data?.length ?? 0) > 0 && (
          <div className='max-h-36 space-y-1 overflow-y-auto rounded-md border p-1'>
            {users.data?.map((user) => (
              <button
                key={user.id}
                type='button'
                disabled={busy}
                aria-pressed={userID === String(user.id)}
                className='hover:bg-muted aria-pressed:bg-muted block w-full rounded-sm px-2 py-1.5 text-left text-sm break-all'
                onClick={() => setUserID(String(user.id))}
              >
                #{user.id} · {user.username} · {user.email}
              </button>
            ))}
          </div>
        )}
        <div className='grid gap-3 sm:grid-cols-2'>
          <label className='space-y-1 text-sm'>
            <span>{t('Payment method')}</span>
            <select
              className={selectClass}
              aria-label={t('Manual whitelist payment method')}
              value={manualMethod}
              disabled={busy}
              onChange={(event) => setManualMethod(event.target.value)}
            >
              <option value=''>{t('Select items...')}</option>
              {props.methodOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className='space-y-1 text-sm'>
            <span>{t('Reason')}</span>
            <Input
              value={reason}
              maxLength={500}
              disabled={busy}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
        </div>
        <Button type='button' size='sm' disabled={busy} onClick={addManual}>
          {t('Add to whitelist')}
        </Button>
      </div>

      <div className='space-y-3 border-t pt-4'>
        <h4 className='text-sm font-medium'>{t('Whitelist review')}</h4>
        <div className='flex flex-wrap items-end gap-2'>
          <label className='space-y-1 text-sm'>
            <span>{t('Status')}</span>
            <select
              className={selectClass}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value)
                setPage(1)
                setReview(null)
              }}
            >
              <option value=''>{t('All')}</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className='space-y-1 text-sm'>
            <span>{t('Filter by user ID')}</span>
            <Input
              inputMode='numeric'
              value={userFilter}
              onChange={(event) => setUserFilter(event.target.value)}
            />
          </label>
          <Button
            type='button'
            variant='outline'
            disabled={busy}
            onClick={() => {
              if (
                userFilter &&
                (!/^[1-9]\d*$/.test(userFilter) ||
                  !Number.isSafeInteger(Number(userFilter)))
              ) {
                setValidation(t('Enter a valid user ID.'))
                return
              }
              setValidation('')
              setActiveFilter(userFilter)
              setPage(1)
              setReview(null)
            }}
          >
            {t('Filter')}
          </Button>
        </div>
        {entries.isFetching && (
          <p role='status' className='text-sm'>
            {t('Loading...')}
          </p>
        )}
        {!entries.isFetching && entries.data?.items?.length === 0 && (
          <p className='text-muted-foreground text-sm'>
            {t('No whitelist entries')}
          </p>
        )}
        {entries.data?.items?.map((entry) => (
          <div
            key={entry.id}
            className='space-y-2 rounded-md border p-3 text-sm'
          >
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='min-w-0 break-words'>
                #{entry.user_id} · {methodLabel(entry.payment_method)}{' '}
                <Badge className='ml-2' variant={reviewColors[entry.status]}>
                  {statusLabels[entry.status]}
                </Badge>
              </div>
              <div className='flex gap-2'>
                {entry.status === 'pending' && (
                  <>
                    <Button
                      variant='success'
                      type='button'
                      size='sm'
                      disabled={busy}
                      onClick={() => {
                        setReview({ entry, action: 'approve' })
                        setReviewReason('')
                      }}
                    >
                      {t('Approve')}
                    </Button>
                    <Button
                      tone='danger'
                      type='button'
                      size='sm'
                      variant='outline'
                      disabled={busy}
                      onClick={() => {
                        setReview({ entry, action: 'reject' })
                        setReviewReason('')
                      }}
                    >
                      {t('Reject')}
                    </Button>
                  </>
                )}
                {entry.status === 'approved' && (
                  <Button
                    tone='warning'
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={busy}
                    onClick={() => {
                      setReview({ entry, action: 'revoke' })
                      setReviewReason('')
                    }}
                  >
                    {t('Revoke')}
                  </Button>
                )}
              </div>
            </div>
            <p className='text-muted-foreground break-words'>
              {entry.source === 'manual'
                ? t('Manual whitelist')
                : `${t('Qualifying paid amount')}: ${entry.currency} ${paymentCentsToAmount(entry.qualified_cents)} / ${paymentCentsToAmount(entry.threshold_cents)} · ${entry.mode === 'single' ? t('Single successful payment') : t('Cumulative successful payments')}`}
            </p>
            {entry.reason && (
              <p className='break-words'>
                {t('Reason')}: {entry.reason}
              </p>
            )}
            {review?.entry.id === entry.id && (
              <div className='space-y-2 border-t pt-2'>
                <p>
                  {t('Confirm whitelist action for user #{{id}}: {{action}}', {
                    id: entry.user_id,
                    action: {
                      approve: t('Approve'),
                      reject: t('Reject'),
                      revoke: t('Revoke'),
                    }[review.action],
                  })}
                </p>
                <Input
                  aria-label={t('Review reason')}
                  value={reviewReason}
                  maxLength={500}
                  disabled={busy}
                  onChange={(event) => setReviewReason(event.target.value)}
                />
                <div className='flex gap-2'>
                  <Button
                    variant={
                      review.action === 'approve' ? 'success' : 'destructive'
                    }
                    type='button'
                    size='sm'
                    disabled={busy}
                    onClick={() =>
                      void run(
                        `entries/${entry.id}/review`,
                        { action: review.action, reason: reviewReason.trim() },
                        () => setReview(null)
                      )
                    }
                  >
                    {t('Confirm')}
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={busy}
                    onClick={() => setReview(null)}
                  >
                    {t('Cancel')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}
        <div className='flex items-center justify-between gap-2 text-sm'>
          <span>
            {t('Total {{count}} entries', { count: entries.data?.total ?? 0 })}
          </span>
          <div className='flex gap-2'>
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={page <= 1 || entries.isFetching || busy}
              onClick={() => {
                setPage(page - 1)
                setReview(null)
              }}
            >
              {t('Previous')}
            </Button>
            <span className='self-center'>{page}</span>
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={
                page * 10 >= (entries.data?.total ?? 0) ||
                entries.isFetching ||
                busy
              }
              onClick={() => {
                setPage(page + 1)
                setReview(null)
              }}
            >
              {t('Next')}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
