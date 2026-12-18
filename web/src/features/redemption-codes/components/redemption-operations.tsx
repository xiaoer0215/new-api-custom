/*
Copyright (C) 2023-2026 QuantumNous
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
*/
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatTimestampToDate } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

import {
  getRedemptionAudit,
  getRedemptionRiskEvents,
  reviewRedemptionRiskEvent,
} from '../api'

export function RedemptionOperations(props: { view: 'risk' | 'audit' }) {
  const { t } = useTranslation()
  const [keyword, setKeyword] = useState('')
  const [auditKeyword, setAuditKeyword] = useState('')
  const [riskPage, setRiskPage] = useState(1)
  const [auditPage, setAuditPage] = useState(1)
  const [reviewing, setReviewing] = useState(false)
  const riskQuery = useQuery({
    queryKey: ['redemption-risk-events', keyword, riskPage],
    enabled: props.view === 'risk',
    queryFn: async () =>
      requireServerSuccess(
        await getRedemptionRiskEvents({ keyword, p: riskPage, page_size: 20 })
      ),
  })
  const auditQuery = useQuery({
    queryKey: ['redemption-audit', auditKeyword, auditPage],
    enabled: props.view === 'audit',
    queryFn: async () =>
      requireServerSuccess(
        await getRedemptionAudit({
          keyword: auditKeyword,
          p: auditPage,
          page_size: 20,
        })
      ),
  })
  const riskRows = riskQuery.data?.data?.items ?? []
  const auditRows = auditQuery.data?.data?.items ?? []

  const review = async (id: number, allow: boolean) => {
    setReviewing(true)
    try {
      const result = await reviewRedemptionRiskEvent(
        id,
        allow,
        allow ? 'admin_allowlisted' : 'admin_reviewed'
      )
      if (!result.success) {
        toast.error(result.message || t('Review failed'))
        return
      }
      toast.success(
        allow
          ? t('Identity added to campaign allowlist')
          : t('Risk event reviewed')
      )
      await riskQuery.refetch()
    } catch {
      toast.error(t('Review failed'))
    } finally {
      setReviewing(false)
    }
  }

  return (
    <div className='space-y-3'>
      {props.view === 'risk' && (
        <section className='space-y-3 rounded-lg border px-4 py-3'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div>
              <h3 className='text-sm font-semibold'>
                {t('Redemption risk events')}
              </h3>
              <p className='text-muted-foreground text-xs'>
                {t(
                  'Related accounts are correlated by protected device and network identifiers.'
                )}
              </p>
            </div>
            <Input
              className='h-8 w-56'
              value={keyword}
              onChange={(event) => {
                setKeyword(event.target.value)
                setRiskPage(1)
              }}
              placeholder={t('Search user, code, identifier or reason')}
            />
          </div>
          {riskQuery.isPending && <p>{t('Loading...')}</p>}
          {riskQuery.isError && (
            <Button onClick={() => void riskQuery.refetch()}>
              {t('Retry')}
            </Button>
          )}
          {riskQuery.isSuccess && riskRows.length === 0 && (
            <p className='text-muted-foreground py-3 text-sm'>
              {t('No risk events found.')}
            </p>
          )}
          {riskRows.length > 0 && (
            <div className='divide-y'>
              {riskRows.map((event) => (
                <div
                  key={event.id}
                  className='flex flex-wrap items-start justify-between gap-3 py-3 text-sm'
                >
                  <div className='min-w-0 space-y-1'>
                    <div className='font-medium'>
                      {t('User {{id}}', { id: event.user_id })} ·{' '}
                      {t('Code ID {{id}}', { id: event.redemption_id })} ·{' '}
                      {formatTimestampToDate(event.created_at)}
                    </div>
                    <div className='text-muted-foreground text-xs break-words'>
                      {t('Reason')}: {t(event.reason)}
                    </div>
                    <div className='text-muted-foreground font-mono text-xs break-all'>
                      IP {event.ip_hash.slice(0, 12)} · {t('Browser')}{' '}
                      {event.browser_hash.slice(0, 12)} · {t('Device')}{' '}
                      {event.device_hash.slice(0, 12)}
                    </div>
                    <div className='text-xs'>
                      {t('Associated accounts')}:{' '}
                      {event.associated_user_ids?.length
                        ? event.associated_user_ids.join(', ')
                        : t('None found')}
                    </div>
                    {event.allowed && (
                      <div className='text-xs text-emerald-600'>
                        {t('Allowlisted')}
                      </div>
                    )}
                  </div>
                  <div className='flex shrink-0 gap-2'>
                    <Button
                      tone='info'
                      size='sm'
                      variant='outline'
                      disabled={event.allowed || reviewing}
                      onClick={() => void review(event.id, true)}
                    >
                      {t('Whitelist')}
                    </Button>
                    <Button
                      tone={event.allowed ? 'warning' : 'success'}
                      size='sm'
                      variant='ghost'
                      disabled={reviewing}
                      onClick={() => void review(event.id, false)}
                    >
                      {event.allowed ? t('Revoke') : t('Resolve')}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className='flex items-center justify-end gap-2'>
            <Button
              size='sm'
              variant='outline'
              disabled={riskPage <= 1 || riskQuery.isFetching}
              onClick={() => setRiskPage((p) => p - 1)}
            >
              {t('Previous')}
            </Button>
            <span>{riskPage}</span>
            <Button
              size='sm'
              variant='outline'
              disabled={
                riskPage * 20 >= (riskQuery.data?.data?.total ?? 0) ||
                riskQuery.isFetching
              }
              onClick={() => setRiskPage((p) => p + 1)}
            >
              {t('Next')}
            </Button>
          </div>
        </section>
      )}

      {props.view === 'audit' && (
        <section className='space-y-3 rounded-lg border px-4 py-3'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div>
              <h3 className='text-sm font-semibold'>
                {t('Redemption audit log')}
              </h3>
              <p className='text-muted-foreground text-xs'>
                {t('Creation, edits, status changes, imports and deletions.')}
              </p>
            </div>
            <Input
              className='h-8 w-56'
              value={auditKeyword}
              onChange={(event) => {
                setAuditKeyword(event.target.value)
                setAuditPage(1)
              }}
              placeholder={t('Search username, IP or action')}
            />
          </div>
          {auditQuery.isPending && <p>{t('Loading...')}</p>}
          {auditQuery.isError && (
            <Button onClick={() => void auditQuery.refetch()}>
              {t('Retry')}
            </Button>
          )}
          {auditQuery.isSuccess && auditRows.length === 0 && (
            <p className='text-muted-foreground py-3 text-sm'>
              {t('No redemption audit entries found.')}
            </p>
          )}
          {auditRows.length > 0 && (
            <div className='divide-y'>
              {auditRows.map((entry) => (
                <div
                  key={entry.id}
                  className='flex flex-wrap justify-between gap-2 py-2 text-sm'
                >
                  <span className='min-w-0 break-words'>
                    {entry.action} · {entry.content}
                  </span>
                  <span className='text-muted-foreground shrink-0 text-xs'>
                    {entry.username} · {entry.ip} ·{' '}
                    {formatTimestampToDate(entry.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className='flex items-center justify-end gap-2'>
            <Button
              size='sm'
              variant='outline'
              disabled={auditPage <= 1 || auditQuery.isFetching}
              onClick={() => setAuditPage((p) => p - 1)}
            >
              {t('Previous')}
            </Button>
            <span>{auditPage}</span>
            <Button
              size='sm'
              variant='outline'
              disabled={
                auditPage * 20 >= (auditQuery.data?.data?.total ?? 0) ||
                auditQuery.isFetching
              }
              onClick={() => setAuditPage((p) => p + 1)}
            >
              {t('Next')}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}
