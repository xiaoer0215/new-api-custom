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
import type { TwoFAStatus } from '@/features/profile/types'
import type { PermissionResourceDef } from '@/lib/admin-permissions'
import { api } from '@/lib/api'
import {
  AuthOperationError,
  authRequestOptions,
  authResult,
} from '@/lib/secure-verification'

export interface AccessTokenStatus {
  exists: boolean
  token_ref: string
  created_at: number | null
  last_used_at: number | null
  last_used_ip: string
}

export interface AccessTokenItem {
  id: number
  name: string
  token_ref: string
  token_hint: string
  scopes: string[]
  expires_at: number
  last_used_at: number
  last_used_ip: string
  created_at: number
}

export interface LegacyAccessToken {
  token_hint: string
  token_ref: string
  created_at: number | null
  last_used_at: number | null
  last_used_ip: string
  retire_at: number
}

export interface AccessTokenList {
  items: AccessTokenItem[]
  legacy: LegacyAccessToken | null
}

export type AccessTokenGroup = 'personal' | 'admin' | 'system'

export interface AccessTokenCatalog {
  groups: { group: AccessTokenGroup; resources: PermissionResourceDef[] }[]
  max_tokens: number
  default_expiry_days: number
}

export interface AccessTokenInput {
  name: string
  scopes: string[]
  expires_at: number
}

export interface AccessTokenUpdate {
  name: string
  scopes?: string[]
}

export interface CreatedAccessToken {
  token: string
  item: AccessTokenItem
}

export interface SecurityKeyStatus {
  has_security_key: boolean
  has_email: boolean
  locked_until: number
  attempts_remaining: number
}

export function getSecurityKeyStatus(): Promise<SecurityKeyStatus> {
  return authResult(
    api.get('/api/user/security-key/status', authRequestOptions)
  )
}

export function sendSecurityKeyCode(turnstile?: string): Promise<unknown> {
  return authResult(
    api.post('/api/user/security-key/send-code', undefined, {
      ...authRequestOptions,
      params: { turnstile },
    })
  )
}

export function setSecurityKey(
  data: {
    security_key: string
    confirm_security_key: string
    current_security_key?: string
    verification_code: string
    recovery?: boolean
  },
  turnstile?: string
): Promise<unknown> {
  return authResult(
    api.post('/api/user/security-key', data, {
      ...authRequestOptions,
      params: { turnstile },
    })
  )
}

export function getAccessTokenStatus(): Promise<AccessTokenStatus> {
  return authResult(
    api.get('/api/user/token/status', authRequestOptions),
    'Failed to load token status'
  )
}

export function listAccessTokens(): Promise<AccessTokenList> {
  return authResult(
    api.get('/api/user/access_tokens', authRequestOptions),
    'Failed to load access tokens'
  )
}

export function getAccessTokenCatalog(): Promise<AccessTokenCatalog> {
  return authResult(
    api.get('/api/user/access_tokens/catalog', authRequestOptions),
    'Failed to load access token catalog'
  )
}

export function getAccessTokenScopes(): Promise<{
  resources: PermissionResourceDef[]
}> {
  return authResult(
    api.get('/api/user/access_tokens/scopes', authRequestOptions),
    'Failed to load access token scopes'
  )
}

export function createAccessToken(
  input: AccessTokenInput,
  proofToken: string,
  signal: AbortSignal
): Promise<CreatedAccessToken>
export function createAccessToken(
  proofToken: string,
  signal: AbortSignal
): Promise<string>
export async function createAccessToken(
  inputOrProof: AccessTokenInput | string,
  proofOrSignal: string | AbortSignal,
  maybeSignal?: AbortSignal
): Promise<CreatedAccessToken | string> {
  const isLegacy = typeof inputOrProof === 'string'
  const input = isLegacy ? undefined : inputOrProof
  const proofToken = isLegacy ? inputOrProof : (proofOrSignal as string)
  const signal = isLegacy ? (proofOrSignal as AbortSignal) : maybeSignal
  if (typeof proofToken !== 'string' || !signal) {
    throw new AuthOperationError('Failed to generate token')
  }
  const created = await authResult<CreatedAccessToken | string>(
    api.post(isLegacy ? '/api/user/token' : '/api/user/access_tokens', input, {
      ...authRequestOptions,
      headers: { 'X-Security-Proof': proofToken },
      singleUseAuthorization: true,
      signal,
    }),
    'Failed to generate token'
  )
  if (isLegacy) {
    if (!created) throw new AuthOperationError('Failed to generate token')
    return created as string
  }
  if (!created || typeof created !== 'object' || !created.token) {
    throw new AuthOperationError('Failed to generate token')
  }
  return created as CreatedAccessToken
}

export function updateAccessToken(
  id: number,
  input: AccessTokenUpdate,
  proof?: { token: string; signal: AbortSignal }
): Promise<AccessTokenItem> {
  const options = proof
    ? {
        ...authRequestOptions,
        headers: { 'X-Security-Proof': proof.token },
        singleUseAuthorization: true,
        signal: proof.signal,
      }
    : authRequestOptions
  return authResult(
    api.patch(`/api/user/access_tokens/${id}`, input, options),
    'Failed to save access token'
  )
}

export function revokeAccessToken(
  id: number,
  proofToken: string,
  signal: AbortSignal
): Promise<void>
export function revokeAccessToken(
  proofToken: string,
  signal: AbortSignal
): Promise<void>
export async function revokeAccessToken(
  idOrProof: number | string,
  proofOrSignal: string | AbortSignal,
  maybeSignal?: AbortSignal
): Promise<void> {
  const isLegacy = typeof idOrProof === 'string'
  const proofToken = isLegacy ? idOrProof : (proofOrSignal as string)
  const signal = isLegacy ? (proofOrSignal as AbortSignal) : maybeSignal
  if (typeof proofToken !== 'string' || !signal) {
    throw new AuthOperationError('Failed to revoke token')
  }
  await authResult<null>(
    api.delete(
      isLegacy ? '/api/user/token' : `/api/user/access_tokens/${idOrProof}`,
      {
        ...authRequestOptions,
        headers: { 'X-Security-Proof': proofToken },
        singleUseAuthorization: true,
        signal,
      }
    ),
    'Failed to revoke token'
  )
}

export async function revokeLegacyAccessToken(
  proofToken: string,
  signal: AbortSignal
): Promise<void> {
  await authResult<null>(
    api.delete('/api/user/access_tokens/legacy', {
      ...authRequestOptions,
      headers: { 'X-Security-Proof': proofToken },
      singleUseAuthorization: true,
      signal,
    }),
    'Failed to revoke token'
  )
}

export interface TwoFASetupData {
  secret: string
  qr_code_data: string
  backup_codes: string[]
  flow_token: string
  expires_at: number
}

export function get2FAStatus(): Promise<TwoFAStatus> {
  return authResult(api.get('/api/user/2fa/status', authRequestOptions))
}

export function setup2FA(
  proofToken: string,
  signal: AbortSignal
): Promise<TwoFASetupData> {
  return authResult(
    api.post('/api/user/2fa/setup', undefined, {
      ...authRequestOptions,
      signal,
      headers: { 'X-Security-Proof': proofToken },
    })
  )
}

export function enable2FA(
  code: string,
  flowToken: string,
  signal: AbortSignal
): Promise<unknown> {
  return authResult(
    api.post(
      '/api/user/2fa/enable',
      { code, flow_token: flowToken },
      {
        ...authRequestOptions,
        signal,
        acceptAuthRotation: true,
        singleUseAuthorization: true,
      }
    )
  )
}
