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
import { requireServerSuccess } from '@/lib/server-error-message'

export type WhitelistRule = {
  id: number
  payment_method: string
  mode: 'cumulative' | 'single'
  currency: string
  threshold_cents: number
  enabled: boolean
}
export type WhitelistEntry = {
  id: number
  user_id: number
  payment_method: string
  rule_id: number
  status: 'pending' | 'approved' | 'rejected' | 'revoked'
  source: string
  qualified_cents: number
  currency: string
  mode: 'cumulative' | 'single'
  threshold_cents: number
  created_at: number
  updated_at: number
  reviewed_by: number
  reason: string
}
type Response<T> = { success: boolean; message?: string; data: T }
const base = '/api/user/topup/whitelist'

export async function getWhitelistRules(): Promise<WhitelistRule[]> {
  const result = await api.get<Response<{ rules: WhitelistRule[] }>>(
    `${base}/rules`
  )
  return requireServerSuccess(result.data).data.rules ?? []
}
export async function getWhitelistEntries(
  status: string,
  userID: string,
  page: number
): Promise<{ items: WhitelistEntry[]; total: number }> {
  const result = await api.get<
    Response<{ items: WhitelistEntry[]; total: number }>
  >(`${base}/entries`, {
    params: {
      status: status || undefined,
      user_id: userID || undefined,
      p: page,
      page_size: 10,
    },
  })
  return requireServerSuccess(result.data).data
}
export async function mutateWhitelist(
  path: string,
  body: unknown
): Promise<void> {
  const result = await api.post<Response<unknown>>(`${base}/${path}`, body)
  requireServerSuccess(result.data)
}

// Parse decimal text without floating-point multiplication or rounding.
export function paymentAmountToCents(value: string): number | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null
  const [whole, fraction = ''] = value.trim().split('.')
  const cents = Number(`${whole}${fraction.padEnd(2, '0')}`)
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null
}

export function paymentCentsToAmount(cents: number): string {
  return `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}
