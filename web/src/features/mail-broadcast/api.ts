import { api } from '@/lib/api'

import type {
  ApiResponse,
  MailBroadcastPayload,
  MailBroadcastPreviewData,
  MailBroadcastResult,
} from './types'

export async function previewMailBroadcastTargets(params: {
  mode: string
  ids_text?: string
  id_from?: number
  id_to?: number
  recent_days?: number
  skip_zero_balance?: boolean
  p?: number
  page_size?: number
}): Promise<ApiResponse<MailBroadcastPreviewData>> {
  const res = await api.get('/api/user/mail_broadcast/targets', { params })
  if (!res.data?.success) {
    throw new Error(res.data?.message || 'Unable to load recipients')
  }
  return res.data
}

export async function sendMailBroadcast(
  payload: MailBroadcastPayload & { request_id: string }
): Promise<ApiResponse<MailBroadcastResult>> {
  const res = await api.post('/api/user/mail_broadcast/send', payload, {
    skipErrorHandler: true,
  })
  return res.data
}

export async function getMailBroadcastProgress(
  requestId: string,
  signal: AbortSignal
) {
  const res = await api.get<ApiResponse<MailBroadcastResult | null>>(
    `/api/user/mail_broadcast/progress/${requestId}`,
    { signal, skipErrorHandler: true }
  )
  if (!res.data.success || res.data.data === undefined) {
    throw new Error('Unable to check broadcast progress')
  }
  return res.data.data
}
