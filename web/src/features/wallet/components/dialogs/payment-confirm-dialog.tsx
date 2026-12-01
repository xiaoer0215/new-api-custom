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
import { Loader2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { formatLocalCurrencyAmount } from '@/lib/currency'
import { formatCredits } from '@/lib/format'

import { getPaymentIcon } from '../../lib'
import type { PaymentMethod } from '../../types'

interface PaymentConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  topupAmount: number
  paymentAmount: number
  processingFee: number
  estimatedCredits: number
  bonusCredits: number
  paymentMethod: PaymentMethod | undefined
  calculating: boolean
  processing: boolean
}

export function PaymentConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  topupAmount,
  paymentAmount,
  processingFee,
  estimatedCredits,
  bonusCredits,
  paymentMethod,
  calculating,
  processing,
}: PaymentConfirmDialogProps) {
  const { t } = useTranslation()
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className='wallet-dialog wallet-payment-dialog max-sm:w-[calc(100vw-1.5rem)] sm:max-w-[420px]'>
        <AlertDialogHeader className='wallet-payment-dialog-header'>
          <AlertDialogTitle className='text-xl font-semibold'>
            {t('Confirm top-up')}
          </AlertDialogTitle>
          <AlertDialogCancel
            className='wallet-payment-close'
            aria-label={t('Close')}
          >
            <X className='size-4' />
          </AlertDialogCancel>
        </AlertDialogHeader>

        <div className='wallet-payment-details'>
          <p className='wallet-payment-caption'>{t('Payment amount')}</p>
          <div className='wallet-payment-total'>
            {calculating ? (
              <Skeleton className='h-9 w-36' />
            ) : (
              formatLocalCurrencyAmount(paymentAmount, {
                digitsLarge: 2,
                digitsSmall: 2,
                abbreviate: false,
              })
            )}
          </div>

          <div className='wallet-payment-line'>
            <span>{t('Original top-up amount')}</span>
            <strong>
              {formatLocalCurrencyAmount(topupAmount, {
                digitsLarge: 2,
                digitsSmall: 2,
                abbreviate: false,
              })}
            </strong>
          </div>

          {topupAmount > paymentAmount - processingFee && !calculating && (
            <div className='wallet-payment-line'>
              <span>{t('Discount')}</span>
              <strong className='wallet-payment-discount'>
                {t('Save {{amount}}', {
                  amount: formatLocalCurrencyAmount(
                    topupAmount - (paymentAmount - processingFee),
                    {
                      digitsLarge: 2,
                      digitsSmall: 2,
                      abbreviate: false,
                    }
                  ),
                })}
              </strong>
            </div>
          )}

          {processingFee > 0 && (
            <div className='wallet-payment-line'>
              <span>{t('Processing fee')}</span>
              {calculating ? (
                <Skeleton className='h-5 w-20' />
              ) : (
                <strong>
                  {formatLocalCurrencyAmount(processingFee, {
                    digitsLarge: 2,
                    digitsSmall: 2,
                    abbreviate: false,
                  })}
                </strong>
              )}
            </div>
          )}

          <div className='wallet-payment-line'>
            <span>{t('Payment Method')}</span>
            <strong className='wallet-payment-method'>
              {getPaymentIcon(
                paymentMethod?.type,
                'h-4 w-4',
                paymentMethod?.icon,
                paymentMethod?.name
              )}
              {paymentMethod?.name}
            </strong>
          </div>

          {bonusCredits > 0 && (
            <div className='wallet-payment-line'>
              <span>{t('Gift')}</span>
              <strong className='wallet-payment-discount'>
                +{formatCredits(bonusCredits)} {t('Credits')}
              </strong>
            </div>
          )}

          <div className='wallet-payment-line wallet-payment-arrival'>
            <span>{t('Estimated credits')}</span>
            <strong>
              {formatCredits(estimatedCredits)} {t('Credits')}
            </strong>
          </div>
        </div>

        <AlertDialogFooter className='wallet-payment-dialog-footer'>
          <AlertDialogAction
            onClick={onConfirm}
            disabled={
              processing || calculating || !paymentMethod || paymentAmount <= 0
            }
          >
            {processing && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
            {t('Top up now')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
