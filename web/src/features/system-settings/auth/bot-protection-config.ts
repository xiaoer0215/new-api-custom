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
import { t } from 'i18next'
import { z } from 'zod'

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

const interval = z.number().int().min(1).max(3600)
const hourlyLimit = z.number().int().min(1).max(100)
const hours = z.number().int().min(1).max(168)

const floodDefaults = {
  login_flood_enabled: true,
  login_flood_fast_reject: true,
  login_flood_per_host: true,
  login_flood_cross_ip: true,
  login_flood_auto_challenge: true,
  login_flood_stats_enabled: true,
  login_flood_threshold: 120,
  login_flood_window_seconds: 10,
  login_flood_recovery_seconds: 300,
  login_flood_ip_limit: 20,
  login_flood_ip_window_seconds: 60,
  login_flood_excluded_hosts: [] as string[],
}

const excludedHosts = z
  .array(z.string())
  .transform((hosts) => [
    ...new Set(hosts.map((host) => host.trim().toLowerCase()).filter(Boolean)),
  ])
  .refine((hosts) => hosts.length <= 32 && hosts.join('').length <= 2048, {
    message: 'Use up to 32 domains and 2,048 characters in total.',
  })
  .refine(
    (hosts) =>
      hosts.every(
        (host) =>
          host.length <= 253 &&
          host
            .split('.')
            .every((part) =>
              /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)
            )
      ),
    { message: 'Enter one domain per line without a protocol, port or path.' }
  )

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
      login_rate_limit_enabled: z.boolean(),
      login_rate_limit_requests: z.number().int().min(1).max(1000),
      login_rate_limit_seconds: z.number().int().min(1).max(86400),
      login_concurrency_enabled: z.boolean(),
      login_max_concurrency: z.number().int().min(1).max(256),
      login_failure_challenge_enabled: z.boolean(),
      login_failure_threshold: z.number().int().min(1).max(100),
      login_failure_window_seconds: z.number().int().min(1).max(86400),
      login_flood_enabled: z.boolean(),
      login_flood_fast_reject: z.boolean(),
      login_flood_per_host: z.boolean(),
      login_flood_cross_ip: z.boolean(),
      login_flood_auto_challenge: z.boolean(),
      login_flood_stats_enabled: z.boolean(),
      login_flood_threshold: z.number().int().min(1).max(10000),
      login_flood_window_seconds: z.number().int().min(1).max(600),
      login_flood_recovery_seconds: z.number().int().min(1).max(86400),
      login_flood_ip_limit: z.number().int().min(1).max(1000),
      login_flood_ip_window_seconds: interval,
      login_flood_excluded_hosts: excludedHosts,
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
  floodSupported?: boolean
  login_flood_stats?: {
    host: string
    attempts: number
    suspicious: number
    rejected: number
    challenges: number
    failed_credentials: number
    active: boolean
    active_until: number
  }[]
  login_stats: {
    failed_credentials: number
    rate_limited: number
    concurrency_limited: number
    challenge_required: number
    challenge_rejected: number
    active_validations: number
  }
}

export const defaultBotProtectionValues: BotProtectionValues = {
  enabled: false,
  site_key: '',
  secret_key: '',
  policy: {
    ...floodDefaults,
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
    login_rate_limit_enabled: true,
    login_rate_limit_requests: 30,
    login_rate_limit_seconds: 300,
    login_concurrency_enabled: true,
    login_max_concurrency: 8,
    login_failure_challenge_enabled: false,
    login_failure_threshold: 5,
    login_failure_window_seconds: 600,
  },
}

type SettingsResponse = {
  success: boolean
  message?: string
  data: BotProtectionSettings
}

export async function getBotProtectionSettings(): Promise<BotProtectionSettings> {
  const response = await api.get<SettingsResponse>('/api/option/bot-protection')
  const data = requireServerSuccess(response.data).data
  return {
    ...data,
    policy: {
      ...defaultBotProtectionValues.policy,
      ...data.policy,
      login_flood_excluded_hosts: data.policy.login_flood_excluded_hosts ?? [],
    },
    floodSupported: typeof data.policy.login_flood_enabled === 'boolean',
  }
}

export async function saveBotProtectionSettings(
  values: BotProtectionValues
): Promise<BotProtectionSettings> {
  const response = await api.put<SettingsResponse>(
    '/api/option/bot-protection',
    values
  )
  const data = requireServerSuccess(response.data).data
  if (typeof data.policy.login_flood_enabled !== 'boolean') {
    throw new Error(
      t('Update the server to save login flood protection settings.')
    )
  }
  return data
}
