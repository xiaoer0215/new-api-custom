export interface ApiResponse<T = unknown> {
  success: boolean
  message?: string
  data?: T
}

export interface MailBroadcastTarget {
  id: number
  username: string
  display_name: string
  email: string
  last_consume_at?: number
}

export interface MailBroadcastPreviewData {
  count: number
  preview: MailBroadcastTarget[]
  p: number
  page_size: number
}

export interface MailBroadcastPayload {
  mode: string
  ids_text?: string
  id_from?: number
  id_to?: number
  recent_days?: number
  skip_zero_balance?: boolean
  subject: string
  content: string
  is_html: boolean
  inbox_category?: string
  inbox_subject_zh?: string
  inbox_content_zh?: string
  inbox_subject_en?: string
  inbox_content_en?: string
  send_email: boolean
  send_site_message: boolean
}

export interface MailBroadcastResult {
  matched: number
  sent: number
  failed: number
  skipped: number
  site_message_sent: number
  failures?: string[]
  request_id?: string
  status?: 'pending' | 'running' | 'succeeded' | 'failed'
  processed?: number
  message?: string
}
