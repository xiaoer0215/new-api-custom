/*
Copyright (C) 2023-2026 QuantumNous
*/
import { toast } from 'sonner'

import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { formatQuota } from '@/lib/format'
import { useAuthStore } from '@/stores/auth-store'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

export const API = api

export async function copy(text: string) {
  return copyToClipboard(text)
}

export function getQuotaPerUnit() {
  const currency = useSystemConfigStore.getState().config?.currency
  return currency?.quotaPerUnit && currency.quotaPerUnit > 0
    ? currency.quotaPerUnit
    : DEFAULT_CURRENCY_CONFIG.quotaPerUnit
}

export function isAdmin() {
  const role = Number(useAuthStore.getState().auth.user?.role || 0)
  return role >= 10
}

export function renderQuota(value: number | string | null | undefined) {
  return formatQuota(Number(value || 0))
}

export function showError(message: unknown) {
  toast.error(String(message || 'Error'))
}

export function showSuccess(message: unknown) {
  toast.success(String(message || 'Success'))
}
