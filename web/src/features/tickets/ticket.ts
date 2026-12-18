/*
Copyright (C) 2023-2026 QuantumNous
*/
import type { TFunction } from 'i18next'
import z from 'zod'

export const ticketSearch = z.object({
  ticketView: z.enum(['admin', 'self']).optional().catch(undefined),
  page: z.coerce.number().int().positive().optional().catch(undefined),
  unread: z.boolean().optional().catch(undefined),
  status: z
    .enum(['open', 'pending', 'processing', 'replied', 'resolved', 'closed'])
    .optional()
    .catch(undefined),
  q: z.string().max(250).optional().catch(undefined),
})
export type TicketSearch = z.infer<typeof ticketSearch>
export type Ticket = {
  id: number
  ticket_no: string
  user_id: number
  username: string
  title: string
  category: string
  priority: string
  status: string
  user_unread: boolean
  admin_unread: boolean
  last_reply_at: number
  created_at: number
  updated_at: number
  closed_at: number
}
export type TicketMessage = {
  id: number
  sender_id: number
  sender_name: string
  sender_role: string
  content: string
  images: string
  created_at: number
}
export type TicketDetail = {
  ticket: Ticket
  messages: TicketMessage[] | null
  user_group: string
  user_quota: number
}

export const getRef = (ticket: Ticket) => String(ticket.ticket_no || ticket.id)
export const categoryLabel = (category: string, t: TFunction) =>
  t(
    CATEGORY_OPTIONS.find((item) => item.value === category)?.label ||
      category ||
      '普通问题'
  )
export const isUnread = (ticket: Ticket, admin: boolean) =>
  admin ? ticket.admin_unread && ticket.status !== 'closed' : ticket.user_unread
export const notifyTicketUnreadChanged = () =>
  window.dispatchEvent(new Event(TICKET_UNREAD_EVENT))
export function ticketImages(value: string): string[] {
  try {
    const images: unknown = JSON.parse(value || '[]')
    return Array.isArray(images)
      ? images.filter(
          (img): img is string =>
            typeof img === 'string' && /^(?:https?:\/\/|\/(?!\/))/.test(img)
        )
      : []
  } catch {
    return []
  }
}
const MIN_CONTENT_LENGTH = 15
const TICKET_UNREAD_EVENT = 'ticket-unread-changed'

export const STATUS_META: Record<string, { cls: string; label: string }> = {
  open: {
    cls: 'border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-300/25 dark:bg-amber-400/20 dark:text-amber-200',
    label: '待处理',
  },
  pending: {
    cls: 'border-orange-200 bg-orange-100 text-orange-800 dark:border-orange-300/25 dark:bg-orange-400/20 dark:text-orange-200',
    label: '等待支持',
  },
  processing: {
    cls: 'border-violet-200 bg-violet-100 text-violet-800 dark:border-violet-300/25 dark:bg-violet-400/20 dark:text-violet-200',
    label: '正在处理',
  },
  replied: {
    cls: 'border-sky-200 bg-sky-100 text-sky-800 dark:border-sky-300/25 dark:bg-sky-400/20 dark:text-sky-200',
    label: '已回复',
  },
  resolved: {
    cls: 'border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-300/25 dark:bg-emerald-400/20 dark:text-emerald-200',
    label: '处理完成',
  },
  closed: {
    cls: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-400/25 dark:bg-slate-400/15 dark:text-slate-200',
    label: '已关闭',
  },
}
export const PRIORITY_META: Record<string, { cls: string; label: string }> = {
  low: { cls: 'bg-muted text-muted-foreground border-border', label: '低' },
  normal: {
    cls: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/25 dark:bg-sky-400/15 dark:text-sky-300',
    label: '普通',
  },
  high: {
    cls: 'bg-(--status-caution)/10 text-warning border-(--status-caution)/25',
    label: '高',
  },
  urgent: {
    cls: 'bg-(--status-error)/10 text-destructive border-(--status-error)/25',
    label: '紧急',
  },
}
export const CATEGORY_OPTIONS = [
  { value: 'general', label: '普通问题' },
  { value: 'account', label: '账号问题' },
  { value: 'billing', label: '充值/账单' },
  { value: 'api', label: 'API/模型' },
  { value: 'drawing', label: '绘图' },
  { value: 'bug', label: 'Bug 反馈' },
]
export const PRIORITY_OPTIONS = [
  { value: 'low', label: '低' },
  { value: 'normal', label: '普通' },
  { value: 'high', label: '高' },
  { value: 'urgent', label: '紧急' },
]
export const STATUS_OPTIONS = [
  { value: 'all', label: '全部状态' },
  { value: 'open', label: '待处理' },
  { value: 'pending', label: '等待支持' },
  { value: 'processing', label: '正在处理' },
  { value: 'replied', label: '已回复' },
  { value: 'resolved', label: '处理完成' },
  { value: 'closed', label: '已关闭' },
]
export const QUICK_REPLIES = [
  '您好，已收到您的反馈，我们正在核实处理中，请稍等。',
  '您好，请补充报错截图、请求时间、模型名称或订单号，方便我们进一步排查。',
  '您好，该问题已处理完成，请您刷新页面或重新尝试。',
  '您好，当前问题需要更多时间排查，我们会尽快同步处理结果。',
  '您好，工单已处理完成，如还有其他问题可以继续回复或新建工单。',
]

const TICKET_SYSTEM_MESSAGE_KEYS = [
  'We have received your ticket. Please wait patiently, and we will reply as soon as possible.',
  'System: This ticket has been closed. If you still need help, please create a new ticket. This ticket will be automatically deleted after 10 days. Thank you for your understanding and support.',
  'This ticket has been closed. If you still need help, please create a new ticket. This ticket will be automatically deleted after 10 days. Thank you for your understanding and support.',
]

const TICKET_TRANSLATABLE_MESSAGES = new Set([
  ...QUICK_REPLIES,
  ...TICKET_SYSTEM_MESSAGE_KEYS,
])

export const translateTicketContent = (
  content: string,
  t: TFunction,
  system = false
) => {
  const text = String(content || '')
  const trimmed = text.trim()
  if (
    system &&
    (trimmed === TICKET_SYSTEM_MESSAGE_KEYS[0] ||
      trimmed ===
        '我们，已经收到您发起的工单，请耐心等待。我们会尽快答复您。' ||
      trimmed === '我们已收到您的工单，请耐心等待，我们会尽快回复。')
  ) {
    return t(
      'Your ticket has been submitted. Our support team will reply soon.'
    )
  }
  const translated = TICKET_TRANSLATABLE_MESSAGES.has(trimmed)
    ? t(trimmed)
    : text
  return String(translated || '').replace(
    /^\s*(\u7cfb\u7edf|\u7cfb\u7d71|System)\s*[:\uff1a]\s*/i,
    ''
  )
}

export const formatTime = (ts: number) => {
  const n = Number(ts || 0)
  if (!n) return '-'
  const d = new Date(n * 1000)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
const normalize = (text: string) =>
  String(text || '')
    .trim()
    .replaceAll(/\s+/g, '')
export const isMeaningful = (text: string) => {
  const chars = [...normalize(text)]
  if (chars.length < MIN_CONTENT_LENGTH) return false
  const counts = new Map()
  let letters = 0
  let digits = 0
  let symbols = 0
  let max = 0
  for (const ch of chars) {
    const c = (counts.get(ch) || 0) + 1
    counts.set(ch, c)
    max = Math.max(max, c)
    if (/\p{L}|\p{Script=Han}/u.test(ch)) letters++
    else if (/\p{N}/u.test(ch)) digits++
    else if (/\p{P}|\p{S}/u.test(ch)) symbols++
  }
  if (letters === 0 && digits + symbols >= chars.length - 1) return false
  if (counts.size <= 3) return false
  if (max / chars.length > 0.65) return false
  return true
}
