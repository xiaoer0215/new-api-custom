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
import { z } from 'zod'

import {
  type PermissionCatalog,
  type AdminPermissionMatrix,
  normalizeAdminPermissions,
} from '@/lib/admin-permissions'
import { quotaUnitsToDollars } from '@/lib/format'
import { ROLE } from '@/lib/roles'

import { DEFAULT_GROUP } from '../constants'
import type { UserFormData, User } from '../types'

// ============================================================================
// Form Schema
// ============================================================================

export const userFormSchema = z.object({
  username: z.string().min(1, 'Username is required'),
  display_name: z.string().optional(),
  password: z.string().optional(),
  role: z.number().optional(),
  quota_dollars: z.number().min(0).optional(),
  group: z.string().optional(),
  remark: z.string().optional(),
  // Per-user limits: 0 means "not limited".
  concurrency_limit: z.number().int().min(0).max(1000).optional(),
  rate_limit_rpm: z.number().int().min(0).max(1000000).optional(),
  access_restricted: z.boolean().optional(),
  block_token_create: z.boolean().optional(),
  block_topup: z.boolean().optional(),
  block_red_packets: z.boolean().optional(),
  restriction_message_zh: z.string().max(500).optional(),
  restriction_message_zh_tw: z.string().max(500).optional(),
  restriction_message_en: z.string().max(500).optional(),
  admin_permissions: z
    .record(z.string(), z.record(z.string(), z.boolean()))
    .optional(),
})

export type UserFormValues = z.infer<typeof userFormSchema>

// ============================================================================
// Form Defaults
// ============================================================================

export const USER_FORM_DEFAULT_VALUES: UserFormValues = {
  username: '',
  display_name: '',
  password: '',
  role: 1, // Default to common user
  quota_dollars: 0,
  group: DEFAULT_GROUP,
  remark: '',
  concurrency_limit: 0,
  rate_limit_rpm: 0,
  access_restricted: false,
  block_token_create: false,
  block_topup: false,
  block_red_packets: false,
  restriction_message_zh: '',
  restriction_message_zh_tw: '',
  restriction_message_en: '',
  // Filled against the backend catalog at render time; see UsersMutateDrawer.
  admin_permissions: {},
}

// ============================================================================
// Form Data Transformation
// ============================================================================

/**
 * Transform form data to API payload
 */
export function transformFormDataToPayload(
  data: UserFormValues,
  userId?: number,
  catalog?: PermissionCatalog
): UserFormData & { id?: number } {
  const payload: UserFormData & { id?: number } = {
    username: data.username,
    display_name: data.display_name || data.username,
    password: data.password || undefined,
  }

  const role = userId === undefined ? data.role || 1 : (data.role ?? 0)

  // Only send the permission matrix when the target is an admin and the catalog
  // is available; without the catalog we cannot build a full matrix, so we omit
  // the field (the backend then leaves existing permissions untouched).
  if (role >= ROLE.ADMIN && catalog) {
    payload.admin_permissions = normalizeAdminPermissions(
      data.admin_permissions as AdminPermissionMatrix | undefined,
      catalog
    )
  }

  // For create: only send required fields
  if (userId === undefined) {
    payload.role = role
  } else {
    // For update: quota is adjusted atomically via /api/user/manage, not sent here
    payload.group = data.group
    payload.remark = data.remark || undefined
    payload.concurrency_limit = data.concurrency_limit ?? 0
    payload.rate_limit_rpm = data.rate_limit_rpm ?? 0
    payload.access_restricted = data.access_restricted ?? false
    payload.block_token_create = data.block_token_create ?? false
    payload.block_topup = data.block_topup ?? false
    payload.block_red_packets = data.block_red_packets ?? false
    payload.restriction_message_zh = data.restriction_message_zh || undefined
    payload.restriction_message_zh_tw =
      data.restriction_message_zh_tw || undefined
    payload.restriction_message_en = data.restriction_message_en || undefined
    payload.id = userId
  }

  return payload
}

/**
 * Transform user data to form defaults. The admin permission matrix is passed
 * through as-is (the backend already returns a full matrix); it is filled against
 * the catalog at render time in UsersMutateDrawer.
 */
export function transformUserToFormDefaults(user: User): UserFormValues {
  return {
    username: user.username,
    display_name: user.display_name,
    password: '',
    role: user.role,
    quota_dollars: quotaUnitsToDollars(user.quota),
    group: user.group || DEFAULT_GROUP,
    remark: user.remark || '',
    // Round-trip the restriction fields so saving the drawer never clears an
    // administrator's limits by sending defaults.
    concurrency_limit: user.concurrency_limit ?? 0,
    rate_limit_rpm: user.rate_limit_rpm ?? 0,
    access_restricted: user.access_restricted ?? false,
    block_token_create: user.block_token_create ?? false,
    block_topup: user.block_topup ?? false,
    block_red_packets: user.block_red_packets ?? false,
    restriction_message_zh: user.restriction_message_zh || '',
    restriction_message_zh_tw: user.restriction_message_zh_tw || '',
    restriction_message_en: user.restriction_message_en || '',
    admin_permissions: user.admin_permissions ?? {},
  }
}
