import { isAxiosError } from 'axios'

import type { BotProtectionSettings } from '@/features/system-settings/auth/bot-protection-config'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export type RiskConfig = {
  enabled: boolean
  observe_only: boolean
  allowlist: string[]
  blocklist: string[]
  blocked_countries: string[]
  login_attempts: number
  attempt_window_seconds: number
  login_failures: number
  failure_window_seconds: number
  ban_seconds: number
  account_failures: number
  account_window_seconds: number
  account_lock_seconds: number
}

type Reason =
  | 'blocklist'
  | 'country'
  | 'attempts'
  | 'failures'
  | 'account'
  | 'credentials'

export type RiskBan = {
  id: string
  kind: 'ip' | 'account'
  reason: Reason
  target: string
  created_at: number
  expires_at: number
}

export type RiskEvent = {
  id: number
  at: number
  ip: string
  host: string
  country: string
  target: string
  reason: Reason
  action: 'observed' | 'blocked' | 'banned' | 'released' | 'failed'
}

export type RiskData = {
  config: RiskConfig
  revision: string
  runtime: {
    attempts: number
    failures: number
    blocked: number
    observed: number
    bans: RiskBan[]
    events: RiskEvent[]
  }
  hosts: NonNullable<BotProtectionSettings['login_flood_stats']>
  login_stats: BotProtectionSettings['login_stats']
  flood_enabled: boolean
  host_stats_enabled: boolean
  turnstile_ready: boolean
  auto_challenge: boolean
}

export type RuleUpdate = { config: RiskConfig; revision: string }
type Payload = { success: boolean; message?: string; data: RiskData }
const endpoint = '/api/admin/ip-risk'

function read(payload: Payload) {
  const { data } = requireServerSuccess(payload)
  if (!data?.config || !data?.runtime || !Array.isArray(data.hosts)) {
    throw new Error('Invalid response')
  }
  return data
}

export async function getRiskData(signal: AbortSignal) {
  // TanStack owns the request lifecycle, including cancellation on remount.
  try {
    return read(
      (await api.get<Payload>(endpoint, { signal, disableDuplicate: true }))
        .data
    )
  } catch (error) {
    // An old gateway returns a relay error for unknown API paths. A disabled
    // module also returns 404, but must never expose an alternate admin view.
    if (
      isAxiosError(error) &&
      error.response?.status === 404 &&
      error.response.data?.error?.type === 'invalid_request_error' &&
      error.response.data.error.message === `Invalid URL (GET ${endpoint})`
    ) {
      return null
    }
    throw error
  }
}

export async function updateRules(input: RuleUpdate) {
  return read((await api.put<Payload>(`${endpoint}/rules`, input)).data)
}

export async function releaseBan(id: string) {
  return read((await api.post<Payload>(`${endpoint}/release`, { id })).data)
}
