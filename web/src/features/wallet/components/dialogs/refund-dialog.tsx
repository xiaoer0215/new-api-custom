import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatLocalCurrencyAmount } from '@/lib/currency'
import { formatCredits } from '@/lib/format'
import { getServerErrorMessage } from '@/lib/server-error-message'

import { getRefundQuote, recordRefund } from '../../api'

export function RefundDialog(props: {
  tradeNo: string
  onClose: () => void
  onSuccess: () => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [requestId] = useState(() => crypto.randomUUID())
  const quote = useQuery({
    queryKey: ['wallet', 'refund-quote', props.tradeNo],
    queryFn: () => getRefundQuote(props.tradeNo),
    staleTime: 0,
  })
  const mutation = useMutation({
    mutationFn: () =>
      recordRefund({
        trade_no: props.tradeNo,
        amount,
        reason: reason.trim(),
        request_id: requestId,
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['wallet'] })
      toast.success(t('Refund recorded. The wallet balance has been updated.'))
      props.onSuccess()
      props.onClose()
    },
  })
  const cents = Math.round(Number(amount) * 100)
  const valid =
    /^\d+(?:\.\d{1,2})?$/.test(amount) &&
    Number.isSafeInteger(cents) &&
    cents > 0 &&
    cents <= (quote.data?.max_refund_cents ?? 0) &&
    reason.trim().length > 0
  let deduction = 0
  if (quote.data && valid) {
    const paid = BigInt(quote.data.paid_cents)
    deduction =
      Number(
        (BigInt(quote.data.refunded_cents + cents) *
          BigInt(quote.data.credited_quota) +
          paid -
          1n) /
          paid
      ) - quote.data.refunded_quota
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) props.onClose()
      }}
      title={t('Record a refund')}
      contentClassName='wallet-dialog sm:max-w-[520px]'
      contentHeight='auto'
      footer={
        <>
          <Button
            variant='outline'
            onClick={props.onClose}
            disabled={mutation.isPending}
          >
            {t('Cancel')}
          </Button>
          <Button
            variant='warning'
            disabled={!valid || quote.isFetching || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? t('Processing...') : t('Confirm refund')}
          </Button>
        </>
      }
    >
      <div className='space-y-5'>
        <p className='text-muted-foreground text-sm'>
          {t(
            'This only updates the wallet and records the refund. Return the payment through your payment provider.'
          )}
        </p>
        <div className='rounded-lg border p-3'>
          <div className='text-muted-foreground text-xs'>
            {t('Order Number')}
          </div>
          <code className='mt-1 block text-sm break-all'>{props.tradeNo}</code>
        </div>
        {quote.isPending && <p>{t('Loading...')}</p>}
        {quote.isError && (
          <p role='alert' className='text-destructive text-sm'>
            {getServerErrorMessage(
              quote.error,
              t('Could not check the refundable amount. Try again.')
            )}
          </p>
        )}
        {quote.data && (
          <>
            <div className='flex justify-between gap-4 text-sm'>
              <span>{t('Available to refund')}</span>
              <strong>
                {formatLocalCurrencyAmount(quote.data.max_refund_cents / 100, {
                  abbreviate: false,
                })}
              </strong>
            </div>
            <p className='text-muted-foreground text-xs'>
              {t('Limited to this order and the Credits still in the wallet.')}
            </p>
            <div className='space-y-2'>
              <Label htmlFor='refund-amount'>{t('Refund amount')}</Label>
              <Input
                id='refund-amount'
                type='number'
                min='0.01'
                step='0.01'
                max={quote.data.max_refund_cents / 100}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                disabled={mutation.isPending}
              />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='refund-reason'>{t('Reason')}</Label>
              <Textarea
                id='refund-reason'
                maxLength={500}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                disabled={mutation.isPending}
              />
            </div>
            {valid && (
              <p className='text-sm'>
                {t('{{credits}} Credits will be removed from this wallet.', {
                  credits: formatCredits(deduction),
                })}
              </p>
            )}
          </>
        )}
        {mutation.isError && (
          <p role='alert' className='text-destructive text-sm'>
            {getServerErrorMessage(
              mutation.error,
              t('The refund could not be recorded. Please try again.')
            )}
          </p>
        )}
      </div>
    </Dialog>
  )
}
