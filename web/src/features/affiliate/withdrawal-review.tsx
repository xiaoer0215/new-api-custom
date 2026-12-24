import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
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
import { Textarea } from '@/components/ui/textarea'
import { parseBillingAmountToQuota, quotaToBillingAmount } from '@/lib/currency'

import { reviewAdminAffiliateWithdrawal } from '../wallet/api'
import type { AffiliateWithdrawal } from '../wallet/types'
import { formatWithdrawalAmount } from './withdrawal-money'

export function WithdrawalReview({
  withdrawal,
  onClose,
  onReviewed,
}: {
  withdrawal: AffiliateWithdrawal
  onClose: () => void
  onReviewed: () => void
}) {
  const { t } = useTranslation()
  const labels = {
    approved: t('Approved'),
    rejected: t('Rejected'),
    paid: t('Paid'),
  }
  const [status, setStatus] = useState<keyof typeof labels>('approved')
  const [note, setNote] = useState('')
  const requested = quotaToBillingAmount(withdrawal.amount)
  const fullAmount = requested.toFixed(8).replace(/\.?0+$/, '')
  const [amount, setAmount] = useState(fullAmount)
  const entered = Number(amount)
  const isFull = entered === Number(fullAmount)
  const paidAmount = isFull
    ? withdrawal.amount
    : parseBillingAmountToQuota(entered)
  const invalidAmount =
    status === 'paid' &&
    (!/^\d+(?:\.\d{1,8})?$/.test(amount) ||
      entered <= 0 ||
      entered > Number(fullAmount) ||
      !Number.isSafeInteger(paidAmount) ||
      paidAmount <= 0 ||
      (!isFull && paidAmount >= withdrawal.amount))
  const missingReason = status === 'rejected' && !note.trim()
  const review = useMutation({
    mutationFn: async () => {
      const result = await reviewAdminAffiliateWithdrawal(withdrawal.id, {
        // Older servers ignore paid_amount. They must reject a partial payout.
        status: status === 'paid' && !isFull ? 'partial' : status,
        ...(status === 'paid' && { paid_amount: paidAmount }),
        ...(note.trim() && { review_note: note.trim() }),
      })
      if (!result.success) {
        throw new Error(t(result.message || 'Failed to review withdrawal'))
      }
    },
    onSuccess: onReviewed,
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !review.isPending) onClose()
      }}
    >
      <DialogContent
        className='max-h-[90dvh] overflow-y-auto sm:max-w-lg'
        showCloseButton={!review.isPending}
      >
        <DialogHeader>
          <DialogTitle>{t('Review withdrawal')}</DialogTitle>
          <DialogDescription>
            {t('Choose the final state and submit a review note.')}
          </DialogDescription>
        </DialogHeader>
        <div className='space-y-4'>
          <div className='bg-muted/50 flex flex-wrap items-center justify-between gap-2 rounded-md p-3 text-sm'>
            <span>{t('Requested amount')}</span>
            <strong className='tabular-nums'>
              {formatWithdrawalAmount(withdrawal.amount)}
            </strong>
          </div>
          <div className='grid gap-2'>
            <Label htmlFor='affiliate-review-status'>{t('Status')}</Label>
            <Select
              value={status}
              disabled={review.isPending}
              onValueChange={(value) => {
                if (
                  value === 'paid' ||
                  value === 'approved' ||
                  value === 'rejected'
                ) {
                  setStatus(value)
                }
              }}
            >
              <SelectTrigger id='affiliate-review-status' className='w-full'>
                <SelectValue>{labels[status]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='approved'>{labels.approved}</SelectItem>
                <SelectItem value='paid'>{labels.paid}</SelectItem>
                <SelectItem value='rejected'>{labels.rejected}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {status === 'paid' && (
            <div className='grid gap-2'>
              <Label htmlFor='affiliate-paid-amount'>{t('Paid amount')}</Label>
              <Input
                id='affiliate-paid-amount'
                inputMode='decimal'
                autoComplete='off'
                value={amount}
                disabled={review.isPending}
                onChange={(event) => setAmount(event.target.value)}
                aria-invalid={invalidAmount}
                aria-describedby='affiliate-returned-amount'
              />
              <div id='affiliate-returned-amount' aria-live='polite'>
                {invalidAmount ? (
                  <p className='text-destructive text-xs'>
                    {t(
                      'Enter a paid amount greater than zero and no more than the requested amount.'
                    )}
                  </p>
                ) : (
                  <div className='flex flex-wrap items-center justify-between gap-2 text-sm text-blue-700 dark:text-blue-300'>
                    <span>{t('Returned to referral earnings')}</span>
                    <strong className='tabular-nums'>
                      {formatWithdrawalAmount(withdrawal.amount - paidAmount)}
                    </strong>
                  </div>
                )}
              </div>
            </div>
          )}
          <div className='grid gap-2'>
            <Label htmlFor='affiliate-review-note'>{t('Review note')}</Label>
            <Textarea
              id='affiliate-review-note'
              value={note}
              disabled={review.isPending}
              required={status === 'rejected'}
              onChange={(event) => setNote(event.target.value)}
              placeholder={
                status === 'rejected'
                  ? t('Rejection reason')
                  : t('Optional review note')
              }
            />
            {missingReason && (
              <p className='text-destructive text-xs'>
                {t('A rejection reason is required.')}
              </p>
            )}
          </div>
          {review.isError && (
            <p role='alert' className='text-destructive text-sm'>
              {review.error.message || t('Failed to review withdrawal')}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button
            variant='outline'
            onClick={onClose}
            disabled={review.isPending}
          >
            {t('Cancel')}
          </Button>
          <Button
            variant={status === 'rejected' ? 'destructive' : 'success'}
            onClick={() => review.mutate()}
            disabled={review.isPending || invalidAmount || missingReason}
          >
            {t('Submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
