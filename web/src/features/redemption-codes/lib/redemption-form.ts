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
import type { TFunction } from 'i18next'
import { z } from 'zod'

import { parseQuotaFromDollars, quotaUnitsToEditableAmount } from '@/lib/format'

import {
  REDEMPTION_VALIDATION,
  getRedemptionFormErrorMessages,
} from '../constants'
import type { RedemptionFormData, Redemption } from '../types'

// ============================================================================
// Form Schema (use getRedemptionFormSchema(t) in components for i18n messages)
// ============================================================================

export function getRedemptionFormSchema(t: TFunction) {
  const msg = getRedemptionFormErrorMessages(t)
  return z
    .object({
      name: z
        .string()
        .min(REDEMPTION_VALIDATION.NAME_MIN_LENGTH, msg.NAME_LENGTH_INVALID)
        .max(REDEMPTION_VALIDATION.NAME_MAX_LENGTH, msg.NAME_LENGTH_INVALID),
      quota_dollars: z.number().min(0, t('Quota must be a positive number')),
      expired_time: z.date().nullable(),
      restriction_type: z.number().int().min(0).max(1),
      campaign: z
        .string()
        .max(80, t('Campaign name must be between 1 and 80 characters')),
      limit_days: z.number().int().min(1).max(365),
      count: z
        .number()
        .min(REDEMPTION_VALIDATION.COUNT_MIN, msg.COUNT_INVALID)
        .max(REDEMPTION_VALIDATION.COUNT_MAX, msg.COUNT_INVALID)
        .optional(),
      starts_time: z.date().nullable(),
      min_created_time: z.date().nullable(),
      batch_note: z.string().max(255),
      allowed_groups: z.string().max(512),
      min_balance_dollars: z.number().min(0),
      min_consumption_dollars: z.number().min(0),
      account_limit: z.number().int().min(0).max(1000),
      ip_limit: z.number().int().min(0).max(1000),
      device_limit: z.number().int().min(0).max(1000),
    })
    .superRefine((values, context) => {
      if (values.restriction_type === 1 && !values.campaign.trim()) {
        context.addIssue({
          code: 'custom',
          path: ['campaign'],
          message: t('Campaign name must be between 1 and 80 characters'),
        })
      }
    })
}

export type RedemptionFormValues = {
  name: string
  quota_dollars: number
  expired_time: Date | null
  count?: number
  restriction_type: number
  campaign: string
  limit_days: number
  starts_time: Date | null
  min_created_time: Date | null
  batch_note: string
  allowed_groups: string
  min_balance_dollars: number
  min_consumption_dollars: number
  account_limit: number
  ip_limit: number
  device_limit: number
}

// ============================================================================
// Form Defaults
// ============================================================================

export const REDEMPTION_FORM_DEFAULT_VALUES: RedemptionFormValues = {
  name: '',
  quota_dollars: 10,
  expired_time: null,
  count: 1,
  restriction_type: 0,
  campaign: '',
  limit_days: 7,
  starts_time: null,
  min_created_time: null,
  batch_note: '',
  allowed_groups: '',
  min_balance_dollars: 0,
  min_consumption_dollars: 0,
  account_limit: 1,
  ip_limit: 1,
  device_limit: 1,
}

// ============================================================================
// Form Data Transformation
// ============================================================================

/**
 * Transform form data to API payload
 */
export function transformFormDataToPayload(
  data: RedemptionFormValues
): RedemptionFormData {
  return {
    name: data.name,
    quota: parseQuotaFromDollars(data.quota_dollars),
    expired_time: data.expired_time
      ? Math.floor(data.expired_time.getTime() / 1000)
      : 0,
    count: data.count || 1,
    restriction_type: data.restriction_type,
    campaign: data.restriction_type === 1 ? data.campaign.trim() : '',
    limit_days: data.restriction_type === 1 ? data.limit_days : 0,
    starts_time: data.starts_time
      ? Math.floor(data.starts_time.getTime() / 1000)
      : 0,
    min_created_time: data.min_created_time
      ? Math.floor(data.min_created_time.getTime() / 1000)
      : 0,
    batch_note: data.batch_note.trim(),
    allowed_groups: data.allowed_groups.trim(),
    min_balance: parseQuotaFromDollars(data.min_balance_dollars),
    min_consumption: parseQuotaFromDollars(data.min_consumption_dollars),
    account_limit: data.account_limit,
    ip_limit: data.ip_limit,
    device_limit: data.device_limit,
  }
}

/**
 * Transform redemption data to form defaults
 */
export function transformRedemptionToFormDefaults(
  redemption: Redemption
): RedemptionFormValues {
  return {
    name: redemption.name,
    quota_dollars: quotaUnitsToEditableAmount(redemption.quota),
    expired_time:
      redemption.expired_time > 0
        ? new Date(redemption.expired_time * 1000)
        : null,
    count: 1,
    restriction_type: redemption.restriction_type ?? 0,
    campaign: redemption.campaign ?? '',
    limit_days:
      redemption.limit_days && redemption.limit_days > 0
        ? redemption.limit_days
        : 7,
    starts_time:
      redemption.starts_time && redemption.starts_time > 0
        ? new Date(redemption.starts_time * 1000)
        : null,
    min_created_time:
      redemption.min_created_time && redemption.min_created_time > 0
        ? new Date(redemption.min_created_time * 1000)
        : null,
    batch_note: redemption.batch_note ?? '',
    allowed_groups: redemption.allowed_groups ?? '',
    min_balance_dollars: quotaUnitsToEditableAmount(
      redemption.min_balance ?? 0
    ),
    min_consumption_dollars: quotaUnitsToEditableAmount(
      redemption.min_consumption ?? 0
    ),
    account_limit: redemption.account_limit ?? 1,
    ip_limit: redemption.ip_limit ?? 1,
    device_limit: redemption.device_limit ?? 1,
  }
}
