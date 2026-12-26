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
import { api } from '@/lib/http-client'

type Status = {
  configured: boolean
  worker_ready: boolean
  repository: string
  current_version: string
  latest_version?: string
  release_notes?: string
  previous_releases?: string[]
  previous_version?: string
  backup_storage?: { path?: string; bytes?: number; image?: string }
  rollback_available: boolean
  update_available: boolean
  check_failed?: boolean
  check_error?: 'access_denied' | 'rate_limited' | 'unavailable'
  release_access_denied?: boolean
  updating: boolean
  phase: string
  update_stage?: string
}

type Response = { success: boolean; data: Status; message?: string }
export type CustomUpdateSelection = {
  action: 'apply' | 'rollback'
  version: string
}

export async function fetchCustomUpdateStatus(check: boolean) {
  const result = check
    ? await api.post<Response>('/api/custom-update/check')
    : await api.get<Response>('/api/custom-update/')
  if (!result.data.success) throw new Error(result.data.message)
  return result.data.data
}

export async function changeCustomVersion({
  action,
  version,
}: CustomUpdateSelection) {
  const result = await api.post<Response>(`/api/custom-update/${action}`, {
    version,
  })
  if (!result.data.success) throw new Error(result.data.message)
}
