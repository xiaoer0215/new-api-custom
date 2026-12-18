import { Link } from '@tanstack/react-router'
import {
  BadgeCheck,
  CreditCard,
  Copy,
  Check,
  MoreHorizontal,
  Ticket,
} from 'lucide-react'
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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import {
  formatCurrencyFromUSD,
  formatLocalCurrencyAmount,
} from '@/lib/currency'
import { formatCredits, formatNumber } from '@/lib/format'

import {
  getStatusConfig,
  getPaymentMethodName,
  formatTimestamp,
} from '../lib/billing'
import type { TopupRecord } from '../types'
import { RefundDialog } from './dialogs/refund-dialog'
import { RefundHistory } from './refund-history'

interface BillingRecordRowProps {
  record: TopupRecord
  isAdmin: boolean
  completing: boolean
  onComplete: () => void
  onRefunded?: () => void
}

export function BillingRecordRow({
  record,
  isAdmin,
  completing,
  onComplete,
  onRefunded,
}: BillingRecordRowProps) {
  const { t } = useTranslation()
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [refundOpen, setRefundOpen] = useState(false)
  const { copyToClipboard, copiedText } = useCopyToClipboard({ notify: false })
  const status = getStatusConfig(record.status)
  const isRedemption = record.record_type === 'redemption'
  const isSubscription = record.record_type === 'subscription'
  const isRefunded = Boolean(record.refunded_cents)
  const statusLabel = isRedemption ? t('Redeemed') : t(status.label)
  const receiptVariant = isRefunded ? 'warning' : status.variant
  let amount = isRedemption
    ? `${formatCredits(record.credited_quota || record.redemption_quota || 0)} ${t('Credits')}`
    : formatCurrencyFromUSD(
        record.payment_provider === 'crypto' ? record.money : record.amount,
        {
          digitsLarge: 2,
          digitsSmall: 2,
          abbreviate: false,
        }
      )
  if (isSubscription) {
    amount = formatLocalCurrencyAmount(record.money, { abbreviate: false })
  }
  const method = getPaymentMethodName(record.payment_method, t)
  let orderSummary = method
  if (isSubscription && record.subscription_plan_title) {
    orderSummary = `${record.subscription_plan_title} · ${method}`
  }
  if (isRedemption) orderSummary = record.redemption_name || ''
  const user = record.display_name || record.username || t('Unknown user')
  let transactionOutcome = t(
    'Payment is pending. Credits have not been added yet.'
  )
  let progressLabel = statusLabel
  let detailAmountLabel = t('Order amount')
  let quotaLabel = t('Order amount · not credited')
  if (record.status === 'success') {
    transactionOutcome = t('Credits have been added to your wallet.')
    progressLabel = t('Credits added')
    detailAmountLabel = t('Paid amount')
    quotaLabel = t('Credits added')
  } else if (record.status === 'expired') {
    transactionOutcome = t('This order expired before Credits were added.')
  } else if (record.status === 'failed') {
    transactionOutcome = t(
      'This payment did not go through. Credits were not added.'
    )
  }
  if (isRedemption) {
    detailAmountLabel = record.credited_quota
      ? t('Credits added')
      : t('Code value')
    if (!record.credited_quota) quotaLabel = t('Code value')
  }
  if (isSubscription) {
    transactionOutcome =
      record.status === 'success'
        ? t('Subscription payment recorded.')
        : t(
            'This order is for a subscription. It does not add Credits to your wallet.'
          )
    progressLabel = statusLabel
  }
  if (isRefunded) {
    transactionOutcome = t('A refund has been recorded for this order.')
    progressLabel = t('Refund recorded')
    quotaLabel = t('Original order amount')
  }
  const creditedQuota =
    record.credited_quota ||
    (isRedemption ? record.redemption_quota : undefined)
  const quotaValue = creditedQuota
    ? `${formatCredits(creditedQuota)} ${t('Credits')}`
    : t('Not recorded')
  const detailAmount = isRedemption
    ? amount
    : formatLocalCurrencyAmount(record.money, { abbreviate: false })
  let orderType = isRedemption ? t('Redemption Code') : t('Topup')
  let OrderIcon = isRedemption ? Ticket : CreditCard
  if (isSubscription) {
    orderType = t('Subscription')
    OrderIcon = BadgeCheck
  }
  return (
    <>
      <article
        className='wallet-bill bg-card min-w-0 rounded-md border p-3 text-xs tabular-nums'
        data-admin={isAdmin}
      >
        <div className='flex min-w-0 items-center gap-2.5 [grid-area:order]'>
          <span className='bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-md'>
            <OrderIcon className='size-[18px]' aria-hidden />
          </span>
          <div className='grid min-w-0 gap-1'>
            <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
              <strong className='text-sm font-semibold'>{orderType}</strong>
              <StatusBadge
                label={isRefunded ? t('Refunded') : statusLabel}
                variant={receiptVariant}
                type='badge'
                copyable={false}
                className='px-2 text-xs'
              />
            </div>
            {orderSummary && (
              <span
                className='text-muted-foreground truncate'
                title={orderSummary}
              >
                {orderSummary}
              </span>
            )}
          </div>
        </div>
        <div className='wallet-bill-reference text-muted-foreground grid min-w-0 gap-1.5 [grid-area:reference]'>
          <time>{formatTimestamp(record.create_time)}</time>
          <button
            type='button'
            className='group/copy hover:text-foreground inline-flex w-fit max-w-full min-w-0 items-center gap-1.5 rounded-sm text-start'
            title={record.trade_no}
            aria-label={t('Copy order number')}
            onClick={() => void copyToClipboard(record.trade_no)}
          >
            <code className='truncate text-xs' dir='ltr'>
              {record.trade_no}
            </code>
            {copiedText === record.trade_no ? (
              <Check className='text-success size-3.5 shrink-0' />
            ) : (
              <Copy className='size-3.5 shrink-0 opacity-70 group-hover/copy:opacity-100' />
            )}
          </button>
        </div>
        {isAdmin && (
          <span className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 [grid-area:user]'>
            <Button
              variant='link'
              size='sm'
              render={
                <Link
                  to='/users'
                  search={{ filter: record.username || user }}
                />
              }
              className='text-foreground block h-auto max-w-full min-w-0 truncate p-0 text-start text-xs font-medium'
            >
              {t('User')}: {user}
            </Button>
            <StatusBadge
              label={`${t('User ID')}: ${record.user_id}`}
              variant='neutral'
              size='sm'
              copyText={String(record.user_id)}
              className='text-muted-foreground rounded-sm text-xs'
            />
          </span>
        )}
        <div className='[&_small]:text-muted-foreground grid min-w-0 gap-1 text-end [overflow-wrap:anywhere] [grid-area:amount] [&_small]:text-xs'>
          <strong className='text-base leading-5 font-semibold'>
            {amount}
          </strong>
          {!isRedemption && !isSubscription && (
            <small>
              {t('Payment')}: {formatNumber(record.money)}
            </small>
          )}
          {isRedemption && (
            <small>
              {record.credited_quota ? t('Credits added') : t('Code value')}
            </small>
          )}
          {Boolean(record.refunded_cents) && (
            <small className='text-warning!'>
              {t('Refunded')}:{' '}
              {formatLocalCurrencyAmount((record.refunded_cents ?? 0) / 100, {
                abbreviate: false,
              })}
            </small>
          )}
        </div>
        <div className='flex items-center gap-1 justify-self-end [grid-area:actions]'>
          <Button
            tone='info'
            variant='outline'
            size='sm'
            className='min-h-8 shadow-none'
            onClick={() => setDetailsOpen(true)}
          >
            {t('Details')}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant='ghost'
                  size='icon'
                  aria-label={t('More actions')}
                />
              }
            >
              <MoreHorizontal className='size-4' />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem
                variant='info'
                onClick={() => copyToClipboard(record.trade_no)}
              >
                <Copy className='size-4' />
                {t('Copy order number')}
              </DropdownMenuItem>
              {isAdmin &&
                !isRedemption &&
                !isSubscription &&
                record.status === 'pending' && (
                  <DropdownMenuItem
                    variant='success'
                    disabled={completing}
                    onClick={onComplete}
                  >
                    <Check className='size-4' />
                    {t('Complete Order')}
                  </DropdownMenuItem>
                )}
              {isAdmin && !isRedemption && !isSubscription && (
                <DropdownMenuItem
                  variant='warning'
                  disabled={record.status !== 'success'}
                  onClick={() => setRefundOpen(true)}
                >
                  {t('Refund')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </article>
      <Dialog
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        title={t('Billing details')}
        contentClassName='wallet-dialog wallet-billing-details sm:max-w-[700px]'
        headerClassName='wallet-billing-details-header'
        bodyClassName='wallet-billing-details-body'
        contentHeight='auto'
      >
        <div
          className='wallet-receipt wallet-receipt-sketch'
          data-status={receiptVariant}
        >
          <section className='wallet-receipt-top'>
            <div className='wallet-receipt-topline'>
              <span>
                {orderType} / {t('Order details')}
              </span>
              <StatusBadge
                label={isRefunded ? t('Refunded') : statusLabel}
                variant={receiptVariant}
                type='badge'
                copyable={false}
                className='h-6 px-2 text-xs'
              />
            </div>
            <div className='wallet-receipt-summary'>
              <div className='wallet-receipt-payment'>
                <div className='wallet-receipt-amount-label'>
                  {detailAmountLabel}
                </div>
                <div className='wallet-receipt-total'>{detailAmount}</div>
                <div className='wallet-receipt-outcome'>
                  <span className='wallet-receipt-state-dot' aria-hidden />
                  {transactionOutcome}
                </div>
              </div>
              <div className='wallet-receipt-quota'>
                <small>{isSubscription ? t('Plan') : quotaLabel}</small>
                <strong>
                  {isSubscription
                    ? record.subscription_plan_title || t('Subscription')
                    : quotaValue}
                </strong>
              </div>
            </div>
          </section>
          <div className='wallet-receipt-columns'>
            <section className='wallet-receipt-main'>
              <h3 className='wallet-receipt-heading'>
                {t('Transaction information')}
              </h3>
              <dl className='wallet-receipt-fields'>
                <div className='wallet-receipt-reference'>
                  <dt>
                    {isRedemption ? t('Code reference') : t('Order Number')}
                  </dt>
                  <dd className='wallet-receipt-order-number'>
                    <code>{record.trade_no}</code>
                    <Button
                      tone='info'
                      variant='ghost'
                      size='icon'
                      aria-label={t('Copy order number')}
                      onClick={() => copyToClipboard(record.trade_no)}
                    >
                      {copiedText === record.trade_no ? (
                        <Check className='size-4' />
                      ) : (
                        <Copy className='size-4' />
                      )}
                    </Button>
                  </dd>
                </div>
                <div>
                  <dt>{t('Created at')}</dt>
                  <dd>{formatTimestamp(record.create_time)}</dd>
                </div>
                <div>
                  <dt>{t('Payment source')}</dt>
                  <dd>{method}</dd>
                </div>
                {isAdmin && (
                  <div>
                    <dt>{t('User')}</dt>
                    <dd>
                      {user} <span>#{record.user_id}</span>
                    </dd>
                  </div>
                )}
                {isRedemption && record.redemption_name && (
                  <div>
                    <dt>{t('Name')}</dt>
                    <dd>{record.redemption_name}</dd>
                  </div>
                )}
              </dl>
            </section>
            <aside className='wallet-receipt-side'>
              <h3 className='wallet-receipt-heading'>
                {t('Processing status')}
              </h3>
              <div className='wallet-receipt-timeline'>
                <div className='wallet-receipt-event'>
                  {t('Order created')}
                  <small>{formatTimestamp(record.create_time)}</small>
                </div>
                <div className='wallet-receipt-event'>
                  {progressLabel}
                  <small>
                    {record.complete_time && !isRefunded
                      ? formatTimestamp(record.complete_time)
                      : t('Current status · no processing time recorded')}
                  </small>
                </div>
              </div>
            </aside>
          </div>
          <footer className='wallet-receipt-footer'>
            {record.status === 'expired' && !isRedemption
              ? t(
                  'This order can no longer be paid. If you already paid, contact support with your payment receipt.'
                )
              : t(
                  'Payment and wallet updates can take a moment. Contact support if the status does not look right.'
                )}
          </footer>
          {!isRedemption && !isSubscription && (
            <RefundHistory tradeNo={record.trade_no} enabled={detailsOpen} />
          )}
        </div>
      </Dialog>
      {refundOpen && (
        <RefundDialog
          tradeNo={record.trade_no}
          onClose={() => setRefundOpen(false)}
          onSuccess={() => onRefunded?.()}
        />
      )}
    </>
  )
}
