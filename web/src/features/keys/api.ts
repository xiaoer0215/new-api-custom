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
import { api } from '@/lib/api'

import type {
  ApiKey,
  ApiResponse,
  GetApiKeysParams,
  GetApiKeysResponse,
  SearchApiKeysParams,
  ApiKeyFormData,
  CreatedApiKeySecret,
  TokenAutoGroupsConfig,
} from './types'

export type GroupAvailabilityBucket = {
  success_count: number
  error_count: number
  total_count: number
  success_rate: number
  status: 'green' | 'orange' | 'red' | string
}

export type GroupAvailabilityStat = {
  group: string
  success_count: number
  error_count: number
  total_count: number
  success_rate: number
  buckets: GroupAvailabilityBucket[]
}

export type NormalizedAvailabilityBucket = GroupAvailabilityBucket & {
  index: number
  hasData: boolean
  synthetic: boolean
}

export type NormalizedGroupAvailability = {
  rate: number
  buckets: NormalizedAvailabilityBucket[]
  effectiveSuccess: number
  effectiveTotal: number
}

export type GroupAvailabilityDisplay = {
  rate: number
  buckets: Array<{ index: number; status: string; hasData: boolean }>
}

export function createSyntheticAvailability(
  bucketCount = 24
): GroupAvailabilityDisplay {
  return {
    rate: 100,
    buckets: Array.from({ length: bucketCount }, (_, index) => ({
      index,
      status: 'green',
      hasData: true,
    })),
  }
}

/** Aggregate every status-board group for the special Auto selection. */
export function createAutoAvailability(
  stats: GroupAvailabilityStat[],
  bucketCount = 24
): GroupAvailabilityDisplay {
  const normalized = stats.map((stat) => ({
    stat,
    availability: normalizeGroupAvailability(stat, bucketCount),
  }))
  const hasRealRequest = stats.some((stat) => {
    const total = Number(stat.total_count)
    return (
      (Number.isFinite(total) && total > 0) ||
      (stat.buckets ?? []).some((bucket) => Number(bucket.total_count) > 0)
    )
  })
  if (!hasRealRequest || stats.length === 0) {
    return createSyntheticAvailability(bucketCount)
  }

  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    let totalRate = 0
    for (const { availability } of normalized) {
      const bucket = availability?.buckets[index]
      if (!bucket || !bucket.hasData) {
        // Auto treats an idle group/interval as one synthetic successful request.
        totalRate += 100
        continue
      }
      totalRate += getStatusBoardBucketAvailability(bucket)
    }
    const rate = totalRate / normalized.length
    let status: GroupAvailabilityBucket['status']
    if (rate < 70) {
      status = 'red'
    } else if (rate < 90) {
      status = 'orange'
    } else {
      status = 'green'
    }
    return { index, status, hasData: true }
  })
  const rate =
    buckets.reduce((sum, bucket) => {
      if (bucket.status === 'red') return sum
      if (bucket.status === 'orange') return sum + 80
      return sum + 100
    }, 0) / buckets.length
  return { rate, buckets }
}

/** Apply one synthetic successful request to every quiet interval after monitoring started. */
export function normalizeGroupAvailability(
  stat: GroupAvailabilityStat,
  bucketCount = 24
): NormalizedGroupAvailability | null {
  const source = stat.buckets ?? []
  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    const bucket = source[index]
    const status = bucket?.status ?? 'unknown'
    const total = Number(bucket?.total_count ?? 0)
    return {
      ...(bucket ?? {
        success_count: 0,
        error_count: 0,
        total_count: 0,
        success_rate: 0,
      }),
      index,
      status,
      total_count: Number.isFinite(total) && total > 0 ? total : 0,
      hasData: false,
      synthetic: false,
    }
  })

  // Empty buckets may be labelled green when the group has historical traffic
  // outside the selected window. That is the same baseline used by
  // /group-monitor and prevents a new pair of empty buckets every day.
  const firstObservedIndex = buckets.findIndex(
    (bucket) => bucket.total_count > 0
  )
  // Before the first real request there is no monitoring baseline. Keep the
  // entire series empty; synthetic successes start only after monitoring has
  // observed its first request.
  // The backend uses a green first bucket when the group has traffic before
  // the selected window. An unknown first bucket means this is a genuinely
  // new group whose first request is inside the current window.
  const hasHistoricalBaseline = buckets[0]?.status === 'green'
  if (firstObservedIndex < 0 && !hasHistoricalBaseline) return null

  const rawSuccess = Number(stat.success_count)
  const rawTotal = Number(stat.total_count)
  const reportedSuccess = Number.isFinite(rawSuccess)
    ? Math.max(0, rawSuccess)
    : 0
  const reportedTotal = Number.isFinite(rawTotal) ? Math.max(0, rawTotal) : 0
  const syntheticStart = hasHistoricalBaseline ? 0 : firstObservedIndex
  let syntheticCount = 0
  const normalizedBuckets = buckets.map((bucket) => {
    const hasRealData = bucket.total_count > 0
    const synthetic = !hasRealData && bucket.index >= syntheticStart
    if (synthetic) syntheticCount += 1
    return {
      ...bucket,
      hasData: hasRealData || synthetic,
      synthetic,
      ...(synthetic ? { status: 'green', success_rate: 100 } : {}),
    }
  })

  const effectiveTotal = reportedTotal + syntheticCount
  const effectiveSuccess = reportedSuccess + syntheticCount
  // Match /status-board and /group-monitor: availability is the mean of the
  // per-time-bucket rates, not a request-weighted ratio. This prevents a busy
  // failing bucket from hiding the availability of the other intervals.
  const bucketRates = normalizedBuckets
    .map(getStatusBoardBucketAvailability)
    .filter(Number.isFinite)
  const bucketRate =
    bucketRates.length > 0
      ? bucketRates.reduce((sum, rate) => sum + rate, 0) / bucketRates.length
      : Number.NaN
  return {
    rate: Number.isFinite(bucketRate) ? bucketRate : 100,
    buckets: normalizedBuckets,
    effectiveSuccess,
    effectiveTotal,
  }
}

export function getStatusBoardBucketAvailability(
  bucket: GroupAvailabilityBucket
) {
  const successCount = Number(bucket.success_count)
  const errorCount = Number(bucket.error_count)
  const reportedTotal = Number(bucket.total_count)
  const success = Number.isFinite(successCount) ? Math.max(0, successCount) : 0
  const error = Number.isFinite(errorCount) ? Math.max(0, errorCount) : 0
  const total =
    Number.isFinite(reportedTotal) && reportedTotal > 0
      ? reportedTotal
      : success + error
  if (total <= 0) return bucket.status === 'unknown' ? Number.NaN : 100
  if (Number.isFinite(successCount)) {
    return Math.max(0, Math.min(100, (success / total) * 100))
  }
  const reportedRate = Number(bucket.success_rate)
  return Number.isFinite(reportedRate)
    ? Math.max(0, Math.min(100, reportedRate))
    : 100
}

export function getStatusBoardGroupAvailability(stat: GroupAvailabilityStat) {
  const buckets = stat.buckets || []
  if (buckets.length === 0) {
    const total = Number(stat.total_count)
    const rate = Number(stat.success_rate)
    return total > 0 && Number.isFinite(rate) ? rate : Number.NaN
  }
  const rates = buckets
    .map(getStatusBoardBucketAvailability)
    .filter(Number.isFinite)
  return rates.length > 0
    ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length
    : Number.NaN
}

type GroupAvailabilityResponse = {
  success: boolean
  message?: string
  data?: GroupAvailabilityStat[]
}

// ============================================================================
// API Key Management
// ============================================================================

// Get paginated API keys list
export async function getApiKeys(
  params: GetApiKeysParams = {}
): Promise<GetApiKeysResponse> {
  const { p = 1, size = 10 } = params
  const res = await api.get(`/api/token/?p=${p}&size=${size}`)
  return res.data
}

// Search API keys by keyword or token (with pagination)
export async function searchApiKeys(
  params: SearchApiKeysParams
): Promise<GetApiKeysResponse> {
  const { keyword = '', token = '', p, size } = params
  const queryParams = new URLSearchParams()
  if (keyword) queryParams.set('keyword', keyword)
  if (token) queryParams.set('token', token)
  if (p != null) queryParams.set('p', String(p))
  if (size != null) queryParams.set('size', String(size))
  const res = await api.get(`/api/token/search?${queryParams.toString()}`)
  return res.data
}

// Get single API key by ID
export async function getApiKey(id: number): Promise<ApiResponse<ApiKey>> {
  const res = await api.get(`/api/token/${id}`)
  return res.data
}

// Get the current user's global Auto order and the per-token selection limit.
export async function getTokenAutoGroups(): Promise<
  ApiResponse<TokenAutoGroupsConfig>
> {
  const res = await api.get('/api/token/auto-groups')
  return res.data
}

export async function getGroupAvailability24h(): Promise<GroupAvailabilityResponse> {
  const res = await api.get(
    '/api/status-board/status?window=24h&all_groups=true',
    {
      skipErrorHandler: true,
      disableDuplicate: true,
    }
  )
  return res.data
}

// Create a new API key
export async function createApiKey(
  data: ApiKeyFormData & {
    key_reveal_policy?: 'once' | 'password'
    status?: 1 | 2
  }
): Promise<ApiResponse<CreatedApiKeySecret>> {
  const res = await api.post('/api/token/', data)
  return res.data
}

// Update an existing API key
export async function updateApiKey(
  data: ApiKeyFormData & { id: number }
): Promise<ApiResponse<ApiKey>> {
  const res = await api.put('/api/token/', data)
  return res.data
}

// Delete a single API key
export async function deleteApiKey(id: number): Promise<ApiResponse> {
  const res = await api.delete(`/api/token/${id}/`)
  return res.data
}

// Batch delete multiple API keys
export async function batchDeleteApiKeys(
  ids: number[]
): Promise<ApiResponse<number>> {
  const res = await api.post('/api/token/batch', { ids })
  return res.data
}

// Update API key status (enable/disable)
export async function updateApiKeyStatus(
  id: number,
  status: number
): Promise<ApiResponse<ApiKey>> {
  const res = await api.put('/api/token/?status_only=true', { id, status })
  return res.data
}

// Fetch the real (unmasked) key for a token by ID
export async function fetchTokenKey(
  id: number,
  password?: string
): Promise<{
  success: boolean
  message?: string
  message_key?: string
  code?: string
  data?: { key: string }
}> {
  const res = password
    ? await api.post(`/api/token/${id}/key`, { password })
    : await api.post(`/api/token/${id}/key`)
  return res.data
}

export async function requirePasswordReveal(id: number, password: string) {
  const res = await api.put(`/api/token/${id}/reveal-policy`, { password })
  return res.data as ApiResponse<ApiKey>
}

export async function rotateExpiredApiKey(id: number): Promise<{
  success: boolean
  message?: string
  data?: { id: number; key: string }
}> {
  const res = await api.post(`/api/token/${id}/rotate-key`)
  return res.data
}

// Batch fetch real (unmasked) keys for multiple tokens
export async function fetchTokenKeysBatch(ids: number[]): Promise<{
  success: boolean
  message?: string
  data?: { keys: Record<number, string> }
}> {
  const res = await api.post('/api/token/batch/keys', { ids })
  return res.data
}
