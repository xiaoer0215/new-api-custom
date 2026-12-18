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
import { Search, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { formatCurrencyFromUSD } from '@/lib/currency'

import { useBillingHistory } from '../../hooks/use-billing-history'
import { BillingRecordRow } from '../billing-record-row'
import { QuotaHistory } from '../quota-history'

interface BillingHistoryDialogProps {
  embedded?: boolean
  showAdminStats?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function BillingHistoryDialog({
  open,
  onOpenChange,
  embedded = false,
  showAdminStats = true,
}: BillingHistoryDialogProps) {
  const { t } = useTranslation()
  const {
    records,
    total,
    page,
    pageSize,
    keyword,
    loading,
    completing,
    clearing,
    stats,
    isAdmin,
    handlePageChange,
    handlePageSizeChange,
    handleSearch,
    handleCompleteOrder,
    handleClearOldPending,
    refresh,
  } = useBillingHistory({ includeStats: showAdminStats })

  const [confirmTradeNo, setConfirmTradeNo] = useState<string | null>(null)
  const [confirmClearOld, setConfirmClearOld] = useState(false)

  useEffect(() => {
    if (open) void refresh()
  }, [open, refresh])

  const totalPages = Math.ceil(total / pageSize)

  const handleConfirmComplete = async () => {
    if (confirmTradeNo) {
      const success = await handleCompleteOrder(confirmTradeNo)
      if (success) {
        setConfirmTradeNo(null)
      }
    }
  }

  const handleConfirmClearOld = async () => {
    const success = await handleClearOldPending()
    if (success) setConfirmClearOld(false)
  }

  return (
    <>
      <BillingHistoryFrame
        embedded={embedded}
        open={open}
        onOpenChange={onOpenChange}
      >
        <div className='min-h-0 space-y-3'>
          {isAdmin && showAdminStats && (
            <div className='wallet-income-grid grid gap-2 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]'>
              {[
                {
                  label: t('Today income'),
                  value: formatCurrencyFromUSD(stats.today_income, {
                    digitsLarge: 2,
                    digitsSmall: 2,
                    abbreviate: false,
                  }),
                },
                {
                  label: t('Yesterday income'),
                  value: formatCurrencyFromUSD(stats.yesterday_income, {
                    digitsLarge: 2,
                    digitsSmall: 2,
                    abbreviate: false,
                  }),
                },
                { label: t('Unpaid orders'), value: stats.unpaid_count },
              ].map((item) => (
                <div
                  key={item.label}
                  className='bg-muted/20 rounded-lg border p-3'
                >
                  <div className='text-muted-foreground text-xs'>
                    {item.label}
                  </div>
                  <div className='mt-1 text-base font-semibold'>
                    {item.value}
                  </div>
                </div>
              ))}
              <Button
                tone='danger'
                variant='outline'
                className='h-full min-h-14 px-3 text-xs whitespace-normal sm:text-sm'
                disabled={clearing}
                onClick={() => setConfirmClearOld(true)}
              >
                {clearing
                  ? t('Processing...')
                  : t('Clear pending orders older than 30 days')}
              </Button>
            </div>
          )}

          {/* Search and Filter Bar */}
          <div className='wallet-billing-toolbar'>
            <div className='relative flex-1'>
              <Search className='text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2' />
              <Input
                placeholder={
                  isAdmin
                    ? t(
                        'Search by order number, username, user ID, or email...'
                      )
                    : t('Search by order number...')
                }
                value={keyword}
                onChange={(e) => handleSearch(e.target.value)}
                className='h-9 pl-10'
              />
            </div>
            <Select
              items={[
                { value: '10', label: t('10 / page') },
                { value: '20', label: t('20 / page') },
                { value: '50', label: t('50 / page') },
                { value: '100', label: t('100 / page') },
              ]}
              value={pageSize.toString()}
              onValueChange={(value) =>
                value !== null && handlePageSizeChange(Number.parseInt(value))
              }
            >
              <SelectTrigger className='h-9 w-[92px] sm:w-32'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  <SelectItem value='10'>{t('10 / page')}</SelectItem>
                  <SelectItem value='20'>{t('20 / page')}</SelectItem>
                  <SelectItem value='50'>{t('50 / page')}</SelectItem>
                  <SelectItem value='100'>{t('100 / page')}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          {/* Records List */}
          <div
            className={
              embedded
                ? 'wallet-records-list'
                : 'wallet-records-list max-h-[min(54vh,520px)] overflow-y-auto'
            }
          >
            {loading && (
              <div className='wallet-billing-records'>
                {['first', 'second', 'third', 'fourth', 'fifth'].map(
                  (placeholder) => (
                    <div
                      key={placeholder}
                      className='rounded-lg border p-3 sm:p-4'
                    >
                      <div className='flex items-start justify-between'>
                        <div className='flex-1 space-y-2'>
                          <Skeleton className='h-4 w-48' />
                          <Skeleton className='h-3 w-32' />
                        </div>
                        <Skeleton className='h-5 w-16' />
                      </div>
                      <div className='mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4'>
                        <Skeleton className='h-3 w-full' />
                        <Skeleton className='h-3 w-full' />
                        <Skeleton className='h-3 w-full' />
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
            {!loading && records.length === 0 && (
              <div className='text-muted-foreground flex min-h-40 flex-col items-center justify-center py-10 text-center'>
                <p className='text-sm font-medium'>
                  {t('No billing records found')}
                </p>
                <p className='mt-1 text-xs'>
                  {keyword
                    ? t('Try adjusting your search')
                    : t('Your transaction history will appear here')}
                </p>
              </div>
            )}
            {!loading && records.length > 0 && (
              <div className='grid min-w-0 gap-2.5'>
                {records.map((record) => (
                  <BillingRecordRow
                    key={`${record.record_type ?? 'topup'}-${record.id}`}
                    record={record}
                    isAdmin={isAdmin}
                    completing={completing}
                    onComplete={() => setConfirmTradeNo(record.trade_no)}
                    onRefunded={() => {
                      void refresh()
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Pagination */}
          {!loading && records.length > 0 && (
            <div className='flex flex-col items-center gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between'>
              <div className='text-muted-foreground text-xs sm:text-sm'>
                {t('Showing')} {(page - 1) * pageSize + 1}-
                {Math.min(page * pageSize, total)} {t('of')} {total}
              </div>
              <div className='flex items-center gap-2'>
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page <= 1}
                  className='h-8 w-8 p-0'
                >
                  <ChevronLeft className='h-4 w-4' />
                </Button>
                <div className='text-muted-foreground flex items-center gap-1 text-sm'>
                  <span className='font-medium'>{page}</span>
                  <span>/</span>
                  <span>{totalPages}</span>
                </div>
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => handlePageChange(page + 1)}
                  disabled={page >= totalPages}
                  className='h-8 w-8 p-0'
                >
                  <ChevronRight className='h-4 w-4' />
                </Button>
              </div>
            </div>
          )}
        </div>
      </BillingHistoryFrame>

      {/* Confirm Complete Order Dialog */}
      <AlertDialog
        open={!!confirmTradeNo}
        onOpenChange={(open) => !open && setConfirmTradeNo(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Complete Order')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Are you sure you want to manually complete this order? The user will be credited with the corresponding quota.'
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={completing}>
              {t('Cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant='success'
              onClick={handleConfirmComplete}
              disabled={completing}
            >
              {completing ? t('Processing...') : t('Confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmClearOld} onOpenChange={setConfirmClearOld}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Confirm cleanup of old pending orders')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Only pending orders created more than 30 days ago will be deleted. Successful paid orders will not be affected.'
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clearing}>
              {t('Cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              onClick={handleConfirmClearOld}
              disabled={clearing}
            >
              {clearing ? t('Processing...') : t('Confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function BillingHistoryFrame(
  props: BillingHistoryDialogProps & { children: ReactNode }
) {
  const { t } = useTranslation()
  if (props.embedded) {
    return (
      <Tabs defaultValue='orders' className='wallet-sketch-billing'>
        <header className='wallet-sketch-billing-head'>
          <div className='wallet-sketch-billing-title'>
            <span className='wallet-sketch-icon'>
              <Search className='size-4' />
            </span>
            <span>
              <strong>{t('Wallet history')}</strong>
              <small>{t('View topups and balance activity')}</small>
            </span>
          </div>
          <TabsList
            className='wallet-sketch-segment'
            aria-label={t('Wallet history')}
          >
            <TabsTrigger value='orders'>{t('Order History')}</TabsTrigger>
            <TabsTrigger value='quota'>{t('Quota history')}</TabsTrigger>
          </TabsList>
        </header>
        <TabsContent
          value='orders'
          keepMounted
          className='wallet-sketch-billing-body'
        >
          {props.children}
        </TabsContent>
        <TabsContent value='quota' className='wallet-sketch-billing-body'>
          <QuotaHistory />
        </TabsContent>
      </Tabs>
    )
  }
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Billing History')}
      description={t('View your topup transaction records and payment history')}
      contentClassName='wallet-dialog sm:max-w-4xl'
      bodyClassName='space-y-3'
      contentHeight='auto'
    >
      {props.children}
    </Dialog>
  )
}
