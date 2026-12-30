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

export type EmailRelay = {
  id: string
  name: string
  enabled: boolean
  type: 'smtp' | 'cloudflare'
  priority: number
  weight: number
  per_minute: number
  per_hour: number
  from: string
  host?: string
  port?: number
  security?: 'starttls' | 'ssl_tls' | 'none'
  username?: string
  account_id?: string
  secret?: string
  has_secret?: boolean
}

export type EmailPoolConfig = {
  revision: number
  strategy: 'failover' | 'weighted'
  enabled: boolean
  channels: EmailRelay[]
}

export type EmailRelayHealth = {
  id: string
  limited: boolean
  success: number
  failed: number
  cooldown_until: number
}

export type EmailAttempt = {
  id: string
  at: number
  kind: string
  outcome: string
}

export type EmailPoolSnapshot = {
  config: EmailPoolConfig
  health: EmailRelayHealth[]
  history: EmailAttempt[]
}

type Response = { success: boolean; message?: string; data: EmailPoolSnapshot }
const base = '/api/option/email-pool'

export async function getEmailPool() {
  const result = await api.get<Response>(base, { skipErrorHandler: true })
  return requireServerSuccess(result.data).data
}

export async function updateEmailPool(config: EmailPoolConfig) {
  const result = await api.put<Response>(base, config)
  return requireServerSuccess(result.data).data
}

export async function testEmailChannel(input: {
  id: string
  revision: number
  email: string
}) {
  const result = await api.post<{ success: boolean; message?: string }>(
    `${base}/test`,
    input,
    {
      skipErrorHandler: true,
      singleUseAuthorization: true,
    }
  )
  requireServerSuccess(result.data)
}
