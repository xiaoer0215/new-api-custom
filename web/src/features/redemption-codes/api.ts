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
  Redemption,
  ApiResponse,
  GetRedemptionsParams,
  GetRedemptionsResponse,
  SearchRedemptionsParams,
  RedemptionFormData,
  RedemptionBatch,
  RedemptionRiskEvent,
} from './types'

// ============================================================================
// Redemption Code Management
// ============================================================================

// Get paginated redemption codes list
export async function getRedemptions(
  params: GetRedemptionsParams = {}
): Promise<GetRedemptionsResponse> {
  const { p = 1, page_size = 10 } = params
  const res = await api.get(`/api/redemption/?p=${p}&page_size=${page_size}`)
  return res.data
}

// Search redemption codes by keyword
export async function searchRedemptions(
  params: SearchRedemptionsParams
): Promise<GetRedemptionsResponse> {
  const {
    keyword = '',
    status = '',
    batch_id = '',
    p = 1,
    page_size = 10,
  } = params
  const queryParams = new URLSearchParams()
  queryParams.set('keyword', keyword)
  if (status) queryParams.set('status', status)
  if (batch_id) queryParams.set('batch_id', batch_id)
  queryParams.set('p', String(p))
  queryParams.set('page_size', String(page_size))
  const res = await api.get(`/api/redemption/search?${queryParams.toString()}`)
  return res.data
}

export async function getRedemptionBatches(): Promise<
  ApiResponse<RedemptionBatch[]>
> {
  return (await api.get('/api/redemption/batches')).data
}

export async function exportRedemptionBatch(batchId: string): Promise<Blob> {
  const result = await api.get(
    `/api/redemption/batches/${encodeURIComponent(batchId)}/export`,
    { responseType: 'blob' }
  )
  return result.data as Blob
}

export async function updateRedemptionBatchStatus(data: {
  batch_id: string
  status: number
  reason?: string
}): Promise<ApiResponse<number>> {
  return (await api.put('/api/redemption/batches/status', data)).data
}

export async function deleteRedemptionBatch(
  batchId: string
): Promise<ApiResponse<number>> {
  return (
    await api.delete(`/api/redemption/batches/${encodeURIComponent(batchId)}`)
  ).data
}

export async function previewRedemption(key: string): Promise<
  ApiResponse<{
    eligible: boolean
    reason?: string
    quota: number
    expires_at: number
    starts_at: number
    campaign: string
    restriction_type: number
  }>
> {
  return (await api.post('/api/redemption/preview', { key })).data
}

export async function getRedemptionRiskEvents(params: {
  keyword?: string
  batch_id?: string
  p?: number
  page_size?: number
}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== '') query.set(key, String(value))
  return (await api.get(`/api/redemption/risk-events?${query.toString()}`))
    .data as ApiResponse<{ items: RedemptionRiskEvent[]; total: number }>
}

export async function reviewRedemptionRiskEvent(
  id: number,
  allow: boolean,
  reason = ''
): Promise<ApiResponse<boolean>> {
  return (
    await api.post(`/api/redemption/risk-events/${id}/review`, {
      allow,
      reason,
    })
  ).data
}

export async function getRedemptionAudit(params: {
  user_id?: number
  keyword?: string
  p?: number
  page_size?: number
}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== '') query.set(key, String(value))
  return (await api.get(`/api/redemption/audit?${query.toString()}`))
    .data as ApiResponse<{
    items: Array<{
      id: number
      user_id: number
      username: string
      ip: string
      action: string
      content: string
      created_at: number
      success: boolean
    }>
    total: number
  }>
}

export async function importRedemptionCSV(
  file: File
): Promise<ApiResponse<{ batch_id: string; count: number }>> {
  const data = new FormData()
  data.append('file', file)
  return (await api.post('/api/redemption/import', data)).data
}

export async function bulkUpdateRedemptions(data: {
  ids: number[]
  action: string
  value?: number
  campaign?: string
  days?: number
  reason?: string
}): Promise<ApiResponse<number>> {
  return (await api.post('/api/redemption/bulk-update', data)).data
}

// Get single redemption code by ID
export async function getRedemption(
  id: number
): Promise<ApiResponse<Redemption>> {
  const res = await api.get(`/api/redemption/${id}`)
  return res.data
}

// Create redemption code(s)
export async function createRedemption(
  data: RedemptionFormData
): Promise<ApiResponse<string[]>> {
  const res = await api.post('/api/redemption/', data)
  return res.data
}

// Update redemption code
export async function updateRedemption(
  data: RedemptionFormData & { id: number }
): Promise<ApiResponse<Redemption>> {
  const res = await api.put('/api/redemption/', data)
  return res.data
}

// Update redemption code status (enable/disable)
export async function updateRedemptionStatus(
  id: number,
  status: number
): Promise<ApiResponse<Redemption>> {
  const res = await api.put('/api/redemption/?status_only=true', { id, status })
  return res.data
}

// Delete a single redemption code
export async function deleteRedemption(id: number): Promise<ApiResponse> {
  const res = await api.delete(`/api/redemption/${id}/`)
  return res.data
}

// Delete invalid redemption codes (used, disabled, expired)
export async function deleteInvalidRedemptions(): Promise<ApiResponse<number>> {
  const res = await api.delete('/api/redemption/invalid')
  return res.data
}

export async function batchDeleteRedemptions(
  ids: number[]
): Promise<ApiResponse<number>> {
  const res = await api.post('/api/redemption/batch', { ids })
  return res.data
}
