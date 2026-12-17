import { api } from '@/lib/api'

import type {
  ApiResponse,
  SiteMessage,
  SiteMessageDraft,
  SiteMessageListData,
} from './types'

export async function getSiteMessages(
  page = 1,
  pageSize = 10,
  signal?: AbortSignal
): Promise<ApiResponse<SiteMessageListData>> {
  const res = await api.get('/api/user/site_message', {
    signal,
    disableDuplicate: !!signal,
    params: {
      p: page,
      page_size: pageSize,
    },
  })
  return res.data
}

export async function getSiteMessage(
  id: string
): Promise<ApiResponse<SiteMessage>> {
  const res = await api.get(`/api/user/site_message/${encodeURIComponent(id)}`)
  return res.data
}

export async function getSiteMessageSummary(): Promise<
  ApiResponse<{ unread: number }>
> {
  const res = await api.get('/api/user/site_message/summary')
  return res.data
}

export async function markSiteMessageRead(id: string): Promise<ApiResponse> {
  const res = await api.post(
    `/api/user/site_message/${encodeURIComponent(id)}/read`
  )
  return res.data
}

export async function markAllSiteMessagesRead(): Promise<ApiResponse> {
  const res = await api.post('/api/user/site_message/read_all')
  return res.data
}

export async function adminGetSiteMessage(
  id: string
): Promise<ApiResponse<SiteMessage>> {
  const res = await api.get(
    `/api/user/site_message/${encodeURIComponent(id)}/admin`
  )
  return res.data
}

export async function adminUpdateSiteMessage(
  id: string,
  data: SiteMessageDraft
): Promise<ApiResponse<SiteMessage>> {
  const res = await api.put(
    `/api/user/site_message/${encodeURIComponent(id)}/admin`,
    data
  )
  return res.data
}
