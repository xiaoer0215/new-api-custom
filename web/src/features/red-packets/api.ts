import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { RedPacket, RedPacketClaim, RedPacketRecipient } from './types'

export async function findRedPacketRecipient(username: string) {
  const response = await api.get<{
    success: boolean
    data: RedPacketRecipient[]
  }>('/api/red-packets/recipient', { params: { username } })
  return requireServerSuccess(response.data).data ?? []
}

export async function getActiveRedPackets(
  includeClaimed = false,
  includeHistory = false
) {
  let params: { include_claimed?: string; include_history?: string } | undefined
  if (includeHistory) {
    params = { include_claimed: 'true', include_history: 'true' }
  } else if (includeClaimed) {
    params = { include_claimed: 'true' }
  }
  const response = await api.get<{ success: boolean; data: RedPacket[] }>(
    '/api/red-packets',
    { params }
  )
  return response.data
}

export async function claimRedPacket(id: number) {
  let deviceFingerprint = ''
  if (typeof window !== 'undefined') {
    const key = 'red-packet-device-fingerprint'
    deviceFingerprint = window.localStorage.getItem(key) || ''
    if (!deviceFingerprint) {
      deviceFingerprint =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`
      window.localStorage.setItem(key, deviceFingerprint)
    }
  }
  const response = await api.post<{ success: boolean; data: RedPacketClaim }>(
    `/api/red-packets/${id}/claim`,
    undefined,
    { headers: { 'X-Device-Fingerprint': deviceFingerprint } }
  )
  return response.data
}

export async function getAdminRedPackets(page = 1, pageSize = 50) {
  const response = await api.get<{
    success: boolean
    data: { items: RedPacket[]; total: number }
  }>('/api/red-packets/admin', { params: { p: page, page_size: pageSize } })
  return response.data
}

export interface CreateRedPacketPayload {
  title: string
  description: string
  title_i18n?: Record<string, string>
  description_i18n?: Record<string, string>
  total_quota: number
  packet_count: number
  start_at: number
  expire_at: number
  template: 1 | 2 | 3 | 4 | 5 | 6
  min_registration_days?: number
  min_consumed_quota?: number
  eligibility_mode?: 'any' | 'all'
  allowed_groups?: string
  whitelist_user_ids?: string
  blacklist_user_ids?: string
  prevent_duplicate_ip?: boolean
  prevent_duplicate_device?: boolean
  prevent_associated_accounts?: boolean
  security_key: string
  verification_code?: string
}

export async function sendRedPacketVerificationCode(totalQuota: number) {
  const response = await api.post<{
    success: boolean
    data: { sent: boolean }
  }>('/api/red-packets/send-verification-code', { total_quota: totalQuota })
  return requireServerSuccess(response.data)
}

export async function createRedPacket(data: CreateRedPacketPayload) {
  const response = await api.post<{ success: boolean; data: RedPacket }>(
    '/api/red-packets',
    data
  )
  return requireServerSuccess(response.data)
}
