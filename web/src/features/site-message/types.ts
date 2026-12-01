export type SiteMessage = {
  id: number
  public_id: string
  user_id: number
  title_zh: string
  content_zh: string
  title_en: string
  content_en: string
  is_read: boolean
  created_at: number
  updated_at: number
  update_history: string
  read_at: number
}

export type SiteMessageListData = {
  items: SiteMessage[]
  total: number
  unread: number
  p: number
  page_size: number
}

export type ApiResponse<T = unknown> = {
  success: boolean
  message?: string
  data?: T
}

export type SiteMessageDraft = {
  title_zh: string
  content_zh: string
  title_en: string
  content_en: string
}
