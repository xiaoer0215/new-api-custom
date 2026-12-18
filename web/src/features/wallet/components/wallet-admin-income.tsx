import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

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
import { Skeleton } from '@/components/ui/skeleton'
import { useIsAdmin } from '@/hooks/use-admin'
import { formatCurrencyFromUSD } from '@/lib/currency'

import { clearOldPendingTopups, getBillingStats, isApiSuccess } from '../api'

export function WalletAdminIncome() {
  const { t } = useTranslation()
  const isAdmin = useIsAdmin()
  const queryClient = useQueryClient()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const statsQuery = useQuery({
    queryKey: ['wallet', 'billing-stats'],
    enabled: isAdmin,
    queryFn: async () => {
      const response = await getBillingStats()
      if (!isApiSuccess(response) || !response.data) {
        throw new Error(response.message || t('Failed to load billing stats'))
      }
      return response.data
    },
    staleTime: 60_000,
  })
  const cleanupMutation = useMutation({
    mutationFn: async () => {
      const response = await clearOldPendingTopups()
      if (!isApiSuccess(response)) {
        throw new Error(
          response.message || t('Failed to clear old pending orders')
        )
      }
      return response.data?.deleted ?? 0
    },
    onSuccess: async (deleted) => {
      toast.success(
        t('Old pending orders cleared: {{count}}', { count: deleted })
      )
      setConfirmOpen(false)
      await queryClient.invalidateQueries({
        queryKey: ['wallet', 'billing-stats'],
      })
      await queryClient.invalidateQueries({
        queryKey: ['wallet', 'billing-history'],
      })
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : t('Failed to clear old pending orders')
      )
    },
  })

  if (!isAdmin) return null

  const stats = statsQuery.data
  const items = [
    { label: t('Today income'), value: stats?.today_income },
    { label: t('Yesterday income'), value: stats?.yesterday_income },
    { label: t('Unpaid orders'), value: stats?.unpaid_count, count: true },
  ]

  return (
    <>
      <section
        className='wallet-admin-income'
        aria-labelledby='wallet-income-title'
      >
        <header className='wallet-admin-income-head'>
          <h2 id='wallet-income-title'>{t('All-site topup income')}</h2>
          <span>{t('Administrator view')}</span>
        </header>
        <div className='wallet-admin-income-grid'>
          {items.map((item) => (
            <div className='wallet-admin-income-stat' key={item.label}>
              <span>{item.label}</span>
              {statsQuery.isPending ? (
                <Skeleton className='mt-2 h-6 w-28' />
              ) : statsQuery.isError ? (
                <strong>—</strong>
              ) : (
                <strong>
                  {item.count
                    ? (item.value ?? 0).toLocaleString()
                    : formatCurrencyFromUSD(item.value ?? 0, {
                        digitsLarge: 2,
                        digitsSmall: 2,
                        abbreviate: false,
                      })}
                </strong>
              )}
            </div>
          ))}
          <Button
            tone='danger'
            variant='outline'
            className='wallet-admin-income-cleanup'
            disabled={cleanupMutation.isPending}
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 className='size-4' />
            <span>{t('Clear pending orders older than 30 days')}</span>
          </Button>
        </div>
      </section>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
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
            <AlertDialogCancel disabled={cleanupMutation.isPending}>
              {t('Cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              disabled={cleanupMutation.isPending}
              onClick={() => cleanupMutation.mutate()}
            >
              {cleanupMutation.isPending ? t('Processing...') : t('Confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
