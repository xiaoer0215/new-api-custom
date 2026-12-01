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

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

const interval = z.number().int().min(1).max(3600)
const hourlyLimit = z.number().int().min(1).max(100)
const hours = z.number().int().min(1).max(168)

export const botProtectionSchema = z.object({
  enabled: z.boolean(),
  site_key: z.string().max(256),
  secret_key: z.string().max(256),
  policy: z
    .object({
      login_register: z.boolean(),
      account_security: z.boolean(),
      checkin: z.boolean(),
      rate_limit_enabled: z.boolean(),
      same_ip_interval_seconds: interval,
      same_ip_hourly_limit: hourlyLimit,
      changed_ip_interval_seconds: interval,
      changed_ip_hourly_limit: hourlyLimit,
      recovery_guard_enabled: z.boolean(),
      recovery_account_limit: z.number().int().min(1).max(20),
      recovery_window_hours: hours,
      recovery_block_hours: hours,
    })
    .refine(
      (value) =>
        value.changed_ip_interval_seconds >= value.same_ip_interval_seconds,
      {
        message:
          'Changed-IP limits must be at least as strict as same-IP limits.',
        path: ['changed_ip_interval_seconds'],
      }
    )
    .refine(
      (value) => value.changed_ip_hourly_limit <= value.same_ip_hourly_limit,
      {
        message:
          'Changed-IP limits must be at least as strict as same-IP limits.',
        path: ['changed_ip_hourly_limit'],
      }
    ),
})

export type BotProtectionValues = z.infer<typeof botProtectionSchema>
export type BotProtectionSettings = Omit<BotProtectionValues, 'secret_key'> & {
  secret_configured: boolean
}

export const defaultBotProtectionValues: BotProtectionValues = {
  enabled: false,
  site_key: '',
  secret_key: '',
  policy: {
    login_register: true,
    account_security: true,
    checkin: true,
    rate_limit_enabled: false,
    same_ip_interval_seconds: 60,
    same_ip_hourly_limit: 3,
    changed_ip_interval_seconds: 300,
    changed_ip_hourly_limit: 2,
    recovery_guard_enabled: false,
    recovery_account_limit: 3,
    recovery_window_hours: 24,
    recovery_block_hours: 24,
  },
}

type SettingsResponse = {
  success: boolean
  message?: string
  data: BotProtectionSettings
}

export async function getBotProtectionSettings(): Promise<BotProtectionSettings> {
  const response = await api.get<SettingsResponse>('/api/option/bot-protection')
  return requireServerSuccess(response.data).data
}

export async function saveBotProtectionSettings(
  values: BotProtectionValues
): Promise<BotProtectionSettings> {
  const response = await api.put<SettingsResponse>(
    '/api/option/bot-protection',
    values
  )
  return requireServerSuccess(response.data).data
}
