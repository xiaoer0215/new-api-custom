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
import type { PermissionCatalog } from '@/lib/admin-permissions'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type {
  User,
  GetUsersParams,
  GetUsersResponse,
  SearchUsersParams,
  UserFormData,
  ManageUserAction,
  ManageUserQuotaPayload,
  ApiResponse,
} from './types'

// ============================================================================
// User Management APIs
// ============================================================================

/**
 * Get paginated users list
 */
export async function getUsers(
  params: GetUsersParams = {}
): Promise<GetUsersResponse> {
  const { p = 1, page_size = 10, sort_by, sort_order } = params
  const res = await api.get('/api/user/', {
    params: {
      p,
      page_size,
      sort_by,
      sort_order,
    },
  })
  return res.data
}

export async function getUserStats(): Promise<
  ApiResponse<{
    total: number
    today_new: number
    yesterday_new: number
  }>
> {
  const res = await api.get('/api/user/stats')
  return res.data
}

/**
 * Search users by keyword or group
 */
export async function searchUsers(
  params: SearchUsersParams
): Promise<GetUsersResponse> {
  const {
    keyword = '',
    exact_username = false,
    group = '',
    role = '',
    status = '',
    p = 1,
    page_size = 10,
    sort_by,
    sort_order,
  } = params
  const queryParams = new URLSearchParams()
  queryParams.set('keyword', keyword)
  if (exact_username) queryParams.set('exact_username', 'true')
  queryParams.set('group', group)
  if (role) queryParams.set('role', role)
  if (status) queryParams.set('status', status)
  queryParams.set('p', String(p))
  queryParams.set('page_size', String(page_size))
  if (sort_by) queryParams.set('sort_by', sort_by)
  if (sort_order) queryParams.set('sort_order', sort_order)
  const res = await api.get(`/api/user/search?${queryParams.toString()}`)
  return res.data
}

/**
 * Get single user by ID
 */
export async function getUser(id: number): Promise<ApiResponse<User>> {
  const res = await api.get(`/api/user/${id}`)
  return res.data
}

/**
 * Create a new user
 */
export async function createUser(
  data: UserFormData,
  proofToken?: string
): Promise<ApiResponse<User>> {
  const res = await api.post(
    '/api/user/',
    data,
    proofToken
      ? {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        }
      : undefined
  )
  return res.data
}

/**
 * Update an existing user
 */
export async function updateUser(
  data: UserFormData & { id: number },
  proofToken?: string
): Promise<ApiResponse<Partial<User>>> {
  const res = await api.put(
    '/api/user/',
    data,
    proofToken
      ? {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        }
      : undefined
  )
  return res.data
}

/**
 * Delete a single user (hard delete)
 */
export async function deleteUser(
  id: number,
  proofToken?: string
): Promise<ApiResponse> {
  const res = await api.delete(
    `/api/user/${id}/`,
    proofToken
      ? {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        }
      : undefined
  )
  return res.data
}

export async function releaseDeletedUser(id: number): Promise<ApiResponse> {
  const res = await api.post(`/api/user/${id}/release`)
  return res.data
}

/**
 * Manage user (promote, demote, enable, disable, delete)
 */
export async function manageUser(
  id: number,
  action: ManageUserAction,
  proofToken?: string
): Promise<ApiResponse<Partial<User>>> {
  const res = await api.post(
    '/api/user/manage',
    { id, action },
    proofToken
      ? {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        }
      : undefined
  )
  return res.data
}

/**
 * Adjust user quota atomically (add/subtract/override)
 */
export async function adjustUserQuota(
  payload: ManageUserQuotaPayload
): Promise<ApiResponse<Partial<User>>> {
  const res = await api.post('/api/user/manage', payload)
  return res.data
}

export interface QuotaCompensationRequest {
  mode: 'credits' | 'group'
  target_group?: string
  system_group?: string
  reason?: string
  expires_at?: number
  rpm?: number
  request_concurrency?: number
  batch_id?: string
  start: number
  end: number
  groups: string[]
  multiplier: number
}

export async function previewQuotaCompensation(
  payload: QuotaCompensationRequest
) {
  const res = await api.post('/api/user/quota-compensation/preview', payload)
  requireServerSuccess(res.data)
  return res.data.data as {
    users: Array<{
      user_id: number
      username: string
      group: string
      used: number
      grant: number
    }>
    count: number
    total_quota: number
  }
}

export async function executeQuotaCompensation(
  payload: QuotaCompensationRequest & { batch_id: string }
) {
  const res = await api.post('/api/user/quota-compensation/execute', payload)
  requireServerSuccess(res.data)
  return res.data.data as { granted: number; failed: number }
}

export async function getGroupCompensationGrants(batchID = '') {
  const res = await api.get('/api/user/quota-compensation/grants', {
    params: batchID ? { batch_id: batchID } : undefined,
  })
  requireServerSuccess(res.data)
  return res.data.data as {
    items: Array<{
      id: number
      user_id: number
      target_group: string
      system_group: string
      reason: string
      expires_at: number
      ended_at: number
      batch_id: string
      token_id: number
    }>
  }
}

export async function endGroupCompensation(id: number) {
  const res = await api.delete(`/api/user/quota-compensation/grants/${id}`)
  requireServerSuccess(res.data)
}

export async function endGroupCompensationBatch(batchID: string) {
  const res = await api.delete(
    `/api/user/quota-compensation/batches/${batchID}`
  )
  requireServerSuccess(res.data)
}

/**
 * Reset user's Passkey registration
 */
export async function resetUserPasskey(
  id: number,
  proofToken?: string
): Promise<ApiResponse> {
  const res = await api.delete(
    `/api/user/${id}/reset_passkey`,
    proofToken
      ? {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        }
      : undefined
  )
  return res.data
}

/**
 * Reset user's Two-Factor Authentication setup
 */
export async function resetUserTwoFA(
  id: number,
  proofToken?: string
): Promise<ApiResponse> {
  const res = await api.delete(
    `/api/user/${id}/2fa`,
    proofToken
      ? {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        }
      : undefined
  )
  return res.data
}

/**
 * Get all available groups
 */
export async function getGroups(): Promise<ApiResponse<string[]>> {
  const res = await api.get('/api/group/')
  return res.data
}

/**
 * Get the permission catalog (resources, actions, and role baselines).
 * Source of truth lives in the backend authz package.
 */
export async function getPermissionCatalog(): Promise<PermissionCatalog> {
  const res = await api.get('/api/authz/catalog')
  requireServerSuccess(res.data)
  return {
    resources: res.data?.data?.resources ?? [],
    roles: res.data?.data?.roles ?? [],
  }
}

// ============================================================================
// Admin Binding Management APIs
// ============================================================================

export interface OAuthBinding {
  provider_id: string
  provider_name: string
  user_id?: number
  external_id?: string
}

/**
 * Get user's custom OAuth bindings (admin)
 */
export async function getUserOAuthBindings(
  userId: number
): Promise<ApiResponse<OAuthBinding[]>> {
  const res = await api.get(`/api/user/${userId}/oauth/bindings`)
  return res.data
}

/**
 * Clear a user's built-in binding (admin)
 */
export async function adminClearUserBinding(
  userId: number,
  bindingType: string,
  proofToken?: string
): Promise<ApiResponse> {
  const res = await api.delete(
    `/api/user/${userId}/bindings/${bindingType}`,
    proofToken
      ? {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        }
      : undefined
  )
  return res.data
}

/**
 * Unbind custom OAuth for a user (admin)
 */
export async function adminUnbindCustomOAuth(
  userId: number,
  providerId: string,
  proofToken?: string
): Promise<ApiResponse> {
  const res = await api.delete(
    `/api/user/${userId}/oauth/bindings/${providerId}`,
    proofToken
      ? {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        }
      : undefined
  )
  return res.data
}
