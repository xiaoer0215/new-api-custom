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
import i18next from 'i18next'
import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'

import { useIsAdmin } from '@/hooks/use-admin'
import { handleServerError } from '@/lib/handle-server-error'

import {
  getUserBillingHistory,
  getAllBillingHistory,
  getBillingStats,
  clearOldPendingTopups,
  completeOrder,
  isApiSuccess,
} from '../api'
import type { TopupRecord } from '../types'

// ============================================================================
// Billing History Hook
// ============================================================================

interface UseBillingHistoryOptions {
  /** Initial page number */
  initialPage?: number
  /** Initial page size */
  initialPageSize?: number
  includeStats?: boolean
}

export function useBillingHistory(options: UseBillingHistoryOptions = {}) {
  const { initialPage = 1, initialPageSize = 10, includeStats = true } = options
  const isAdmin = useIsAdmin()

  const [records, setRecords] = useState<TopupRecord[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(initialPage)
  const [pageSize, setPageSize] = useState(initialPageSize)
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [stats, setStats] = useState({
    today_income: 0,
    yesterday_income: 0,
    unpaid_count: 0,
  })

  /**
   * Fetch billing history
   */
  const fetchBillingHistory = useCallback(async () => {
    setLoading(true)
    try {
      const response = isAdmin
        ? await getAllBillingHistory(page, pageSize, keyword)
        : await getUserBillingHistory(page, pageSize, keyword)

      if (isApiSuccess(response) && response.data) {
        setRecords(response.data.items || [])
        setTotal(response.data.total || 0)
      } else {
        handleServerError(response, i18next.t('Failed to load billing history'))
        setRecords([])
        setTotal(0)
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to fetch billing history:', error)
      toast.error(i18next.t('Failed to load billing history'))
      setRecords([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }, [isAdmin, page, pageSize, keyword])

  const fetchBillingStats = useCallback(async () => {
    if (!isAdmin || !includeStats) return
    try {
      const response = await getBillingStats()
      if (isApiSuccess(response) && response.data) {
        setStats(response.data)
      }
    } catch {
      // ignore stats failure
    }
  }, [includeStats, isAdmin])

  /**
   * Complete a pending order (admin only)
   */
  const handleCompleteOrder = useCallback(
    async (tradeNo: string) => {
      if (!isAdmin) {
        toast.error(i18next.t('Admin access required'))
        return false
      }

      setCompleting(true)
      try {
        const response = await completeOrder({ trade_no: tradeNo })
        if (isApiSuccess(response)) {
          toast.success(i18next.t('Order completed successfully'))
          await Promise.all([fetchBillingHistory(), fetchBillingStats()])
          return true
        } else {
          handleServerError(response, i18next.t('Failed to complete order'))
          return false
        }
      } catch (error) {
        handleServerError(error, i18next.t('Failed to complete order'))
        return false
      } finally {
        setCompleting(false)
      }
    },
    [isAdmin, fetchBillingHistory, fetchBillingStats]
  )

  const handleClearOldPending = useCallback(async () => {
    if (!isAdmin) {
      toast.error(i18next.t('Admin access required'))
      return false
    }
    setClearing(true)
    try {
      const response = await clearOldPendingTopups()
      if (isApiSuccess(response)) {
        toast.success(
          i18next.t('Old pending orders cleared: {{count}}', {
            count: response.data?.deleted ?? 0,
          })
        )
        await Promise.all([fetchBillingHistory(), fetchBillingStats()])
        return true
      }
      toast.error(
        response.message || i18next.t('Failed to clear old pending orders')
      )
      return false
    } catch {
      toast.error(i18next.t('Failed to clear old pending orders'))
      return false
    } finally {
      setClearing(false)
    }
  }, [fetchBillingHistory, fetchBillingStats, isAdmin])

  /**
   * Change page
   */
  const handlePageChange = useCallback((newPage: number) => {
    setPage(newPage)
  }, [])

  /**
   * Change page size
   */
  const handlePageSizeChange = useCallback((newPageSize: number) => {
    setPageSize(newPageSize)
    setPage(1) // Reset to first page when changing page size
  }, [])

  /**
   * Search by keyword
   */
  const handleSearch = useCallback((newKeyword: string) => {
    setKeyword(newKeyword)
    setPage(1) // Reset to first page when searching
  }, [])

  // Fetch data when dependencies change
  useEffect(() => {
    fetchBillingHistory()
  }, [fetchBillingHistory])

  useEffect(() => {
    fetchBillingStats()
  }, [fetchBillingStats])

  const refresh = useCallback(
    async () => Promise.all([fetchBillingHistory(), fetchBillingStats()]),
    [fetchBillingHistory, fetchBillingStats]
  )

  return {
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
  }
}
