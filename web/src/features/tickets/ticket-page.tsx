// @ts-nocheck
import { useNavigate } from '@tanstack/react-router'
import i18next from 'i18next'
import {
  ArrowLeft,
  CheckCircle2,
  CircleDotDashed,
  Clock3,
  Inbox,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react'
/*
Copyright (C) 2023-2026 QuantumNous
*/
import React, {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { api } from '@/lib/api'
import { formatQuota } from '@/lib/format'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

const PAGE_SIZE = 10
const MAX_IMAGE_COUNT = 6
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MIN_CONTENT_LENGTH = 15
const TICKET_UNREAD_EVENT = 'ticket-unread-changed'

const STATUS_META = {
  open: {
    cls: 'bg-blue-500/10 text-blue-500 border-blue-500/25',
    label: '待处理',
  },
  pending: {
    cls: 'bg-amber-500/10 text-amber-500 border-amber-500/25',
    label: '等待支持',
  },
  processing: {
    cls: 'bg-violet-500/10 text-violet-500 border-violet-500/25',
    label: '正在处理',
  },
  replied: {
    cls: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/25',
    label: '已回复',
  },
  resolved: {
    cls: 'bg-cyan-500/10 text-cyan-500 border-cyan-500/25',
    label: '处理完成',
  },
  closed: {
    cls: 'bg-muted text-muted-foreground border-border',
    label: '已关闭',
  },
}
const PRIORITY_META = {
  low: { cls: 'bg-muted text-muted-foreground border-border', label: '低' },
  normal: {
    cls: 'bg-blue-500/10 text-blue-500 border-blue-500/25',
    label: '普通',
  },
  high: {
    cls: 'bg-amber-500/10 text-amber-500 border-amber-500/25',
    label: '高',
  },
  urgent: {
    cls: 'bg-rose-500/10 text-rose-500 border-rose-500/25',
    label: '紧急',
  },
}
const CATEGORY_OPTIONS = [
  { value: 'general', label: '普通问题' },
  { value: 'account', label: '账号问题' },
  { value: 'billing', label: '充值/账单' },
  { value: 'api', label: 'API/模型' },
  { value: 'drawing', label: '绘图' },
  { value: 'bug', label: 'Bug 反馈' },
]
const PRIORITY_OPTIONS = [
  { value: 'low', label: '低' },
  { value: 'normal', label: '普通' },
  { value: 'high', label: '高' },
  { value: 'urgent', label: '紧急' },
]
const STATUS_OPTIONS = [
  { value: 'all', label: '全部状态' },
  { value: 'open', label: '待处理' },
  { value: 'pending', label: '等待支持' },
  { value: 'processing', label: '正在处理' },
  { value: 'replied', label: '已回复' },
  { value: 'resolved', label: '处理完成' },
  { value: 'closed', label: '已关闭' },
]
const QUICK_REPLIES = [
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

const translateTicketContent = (content, t) => {
  const text = String(content || '')
  const trimmed = text.trim()
  const translated = TICKET_TRANSLATABLE_MESSAGES.has(trimmed)
    ? t(trimmed)
    : text
  return String(translated || '').replace(
    /^\s*(\u7cfb\u7edf|\u7cfb\u7d71|System)\s*[:\uff1a]\s*/i,
    ''
  )
}

const resolveTicketErrorMessage = (error, fallback = 'Request failed') => {
  const code = error?.response?.data?.code
  const serverMessage = error?.response?.data?.message
  const raw = String(
    serverMessage || error?.message || error || fallback || 'Request failed'
  )
  if (
    code === 'AUTH_UNAUTHORIZED' ||
    code === 'AUTH_TOKEN_EXPIRED' ||
    /access token/i.test(raw) ||
    raw.includes('access token')
  ) {
    return i18next.t(
      'Your sign-in session is no longer valid. Please sign in again.'
    )
  }
  if (raw === 'Network Error' || /network error/i.test(raw)) {
    return i18next.t(
      'Network error. Please check your connection and try again.'
    )
  }
  return i18next.t(raw)
}
const showError = (msg) => toast.error(resolveTicketErrorMessage(msg, 'Error'))
const showSuccess = (msg) => toast.success(i18next.t(String(msg || 'Success')))
const notifyTicketUnreadChanged = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(TICKET_UNREAD_EVENT))
  }
}
const getRef = (ticket) => String(ticket?.ticket_no || ticket?.id || '').trim()
const formatTime = (ts) => {
  const n = Number(ts || 0)
  if (!n) return '-'
  const d = new Date(n * 1000)
  const p = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
const normalize = (text) =>
  String(text || '')
    .trim()
    .replaceAll(/\s+/g, '')
const isMeaningful = (text) => {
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
const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })

function Badge({ meta, children }) {
  return (
    <span
      className={`inline-flex items-center rounded-[5px] border px-2.5 py-1 text-xs font-bold ${meta.cls}`}
    >
      {children}
    </span>
  )
}
function StatusBadge({ status, t }) {
  const meta = STATUS_META[status] || STATUS_META.open
  return <Badge meta={meta}>{t(meta.label)}</Badge>
}
function PriorityBadge({ priority, t }) {
  const meta = PRIORITY_META[priority] || PRIORITY_META.normal
  return <Badge meta={meta}>{t(meta.label)}</Badge>
}
const categoryLabel = (value, t) =>
  t(
    CATEGORY_OPTIONS.find((i) => i.value === value)?.label ||
      value ||
      '普通问题'
  )

const formatUserGroupLabel = (group, t) => {
  const value = String(group || '').trim()
  if (!value) return '-'
  return /^(s?vip|pro)$/i.test(value) ? t('Pro') : value
}

function TicketMessages({ detail, user, t }) {
  const listRef = useRef(null)
  const messages = Array.isArray(detail?.messages) ? detail.messages : []

  useEffect(() => {
    const node = listRef.current
    if (!node) return undefined
    const timer = window.setTimeout(() => {
      node.scrollTop = node.scrollHeight
    }, 80)
    return () => window.clearTimeout(timer)
  }, [detail?.ticket?.id, messages.length])

  if (!detail?.ticket) {
    return (
      <div className='text-muted-foreground flex min-h-0 flex-1 items-center justify-center p-12 text-center'>
        {t('请选择工单')}
      </div>
    )
  }

  return (
    <div
      ref={listRef}
      className='h-[calc(100dvh-390px)] max-h-[460px] min-h-[220px] flex-1 space-y-3 overflow-x-hidden overflow-y-auto p-3 lg:h-auto lg:max-h-none lg:min-h-0'
    >
      {messages.length === 0 ? (
        <div className='bg-muted/30 text-muted-foreground rounded-[6px] border border-dashed p-10 text-center text-sm font-semibold'>
          {t('暂无回复记录')}
        </div>
      ) : (
        messages.map((m) => {
          let imgs = []
          try {
            imgs = JSON.parse(m.images || '[]')
          } catch {}
          const system = m.sender_role === 'system'
          const adminMsg = m.sender_role === 'admin'
          const mine =
            Number(m.sender_id) === Number(user?.id) && !adminMsg && !system
          let displayName = m.sender_name || t('用户')
          let roleMeta = {
            bubble: 'border-emerald-500/30 bg-emerald-500/10 text-foreground',
            label:
              'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
          }
          if (system) {
            displayName = t('系统')
            roleMeta = {
              bubble: 'border-amber-500/30 bg-amber-500/10 text-foreground',
              label:
                'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300',
            }
          } else if (adminMsg) {
            displayName = t('Operator')
            roleMeta = {
              bubble: 'border-violet-500/30 bg-violet-500/10 text-foreground',
              label:
                'border-violet-500/35 bg-violet-500/15 text-violet-700 dark:text-violet-300',
            }
          } else if (mine) {
            displayName = t('我')
            roleMeta = {
              bubble: 'border-primary bg-primary text-primary-foreground',
              label:
                'border-primary-foreground/30 bg-primary-foreground/15 text-primary-foreground',
            }
          }
          return (
            <div
              key={m.id}
              className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[94%] rounded-[6px] border p-3 shadow-sm sm:max-w-[82%] ${roleMeta.bubble}`}
              >
                <div className='mb-2 flex flex-wrap items-center gap-2 text-xs'>
                  <span
                    className={`rounded-[5px] border px-2 py-0.5 font-black shadow-sm ${roleMeta.label}`}
                  >
                    {displayName}
                  </span>
                  <span className='opacity-70'>{formatTime(m.created_at)}</span>
                </div>
                <div className='text-sm leading-6 break-words whitespace-pre-wrap'>
                  {translateTicketContent(m.content, t)}
                </div>
                {Array.isArray(imgs) && imgs.length > 0 && (
                  <div className='mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3'>
                    {imgs.map((url) => (
                      <a href={url} target='_blank' rel='noreferrer' key={url}>
                        <img
                          src={url}
                          className='h-24 w-full rounded-[6px] border object-cover'
                        />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        })
      )}
    </div>
  )
}

function ImageUploader({ value, onChange, disabled, onUploadingChange }) {
  const { t } = useTranslation()
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const images = Array.isArray(value) ? value : []
  const uploadFiles = async (files) => {
    const list = [...(files || [])]
    if (!list.length || disabled) return
    const remain = MAX_IMAGE_COUNT - images.length
    if (remain <= 0) return showError(t('最多只能上传 6 张图片'))
    setUploading(true)
    onUploadingChange?.(true)
    const uploaded = []
    try {
      for (const file of list.slice(0, remain)) {
        if (!String(file.type || '').startsWith('image/')) {
          showError(`${file.name} ${t('不是图片文件')}`)
          continue
        }
        if (file.size > MAX_IMAGE_BYTES) {
          showError(`${file.name} ${t('超过 5MB 限制')}`)
          continue
        }
        const dataUrl = await readFileAsDataUrl(file)
        const res = await api.post(
          '/api/ticket/upload',
          { image: dataUrl, filename: file.name || `ticket-${Date.now()}.png` },
          { skipErrorHandler: true }
        )
        if (!res.data?.success || !res.data?.data?.url) {
          throw new Error(res.data?.message || t('图片上传失败'))
        }
        uploaded.push(res.data.data.url)
      }
      if (uploaded.length) {
        onChange([...images, ...uploaded].slice(0, MAX_IMAGE_COUNT))
        showSuccess(t('图片已上传'))
      }
    } catch (e) {
      showError(e)
    } finally {
      setUploading(false)
      onUploadingChange?.(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }
  return (
    <div className='space-y-2'>
      <input
        ref={inputRef}
        type='file'
        accept='image/png,image/jpeg,image/webp,image/gif'
        multiple
        className='hidden'
        onChange={(e) => uploadFiles(e.target.files)}
      />
      <div className='flex flex-wrap items-center gap-2'>
        <button
          type='button'
          disabled={disabled || uploading || images.length >= MAX_IMAGE_COUNT}
          onClick={() => inputRef.current?.click()}
          className='border-border bg-background hover:bg-muted inline-flex h-9 items-center gap-2 rounded-[6px] border px-3 text-sm font-semibold disabled:opacity-60'
        >
          <Upload size={15} />
          {uploading ? t('上传中...') : t('上传图片')}
        </button>
        <span className='text-muted-foreground text-xs'>
          {t('单张最大 5MB，最多 6 张。')}
        </span>
      </div>
      {images.length > 0 && (
        <div className='grid grid-cols-3 gap-2 sm:grid-cols-6'>
          {images.map((url) => (
            <div
              key={url}
              className='bg-muted relative overflow-hidden rounded-[6px] border'
            >
              <a href={url} target='_blank' rel='noreferrer'>
                <img src={url} className='h-20 w-full object-cover' />
              </a>
              <button
                type='button'
                className='bg-background/85 absolute top-1 right-1 rounded-[6px] p-1'
                onClick={() => onChange(images.filter((x) => x !== url))}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function TicketPage({ ticketRef = '' }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.auth.user)
  const admin = Number(user?.role || 0) >= ROLE.ADMIN
  const [activeTab, setActiveTab] = useState(admin ? 'admin' : 'self')
  const adminMode = activeTab === 'admin'
  const [status, setStatus] = useState('all')
  const [keyword, setKeyword] = useState('')
  const [tickets, setTickets] = useState([])
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)
  const [recipientSearch, setRecipientSearch] = useState('')
  const [recipientUsers, setRecipientUsers] = useState([])
  const [recipientLoading, setRecipientLoading] = useState(false)
  const [recipientError, setRecipientError] = useState('')
  const [recipientUser, setRecipientUser] = useState(null)
  const [createForm, setCreateForm] = useState({
    title: '',
    category: 'general',
    priority: 'normal',
    content: '',
  })
  const [createImages, setCreateImages] = useState([])
  const [createUploading, setCreateUploading] = useState(false)
  const [replyContent, setReplyContent] = useState('')
  const [replyImages, setReplyImages] = useState([])
  const [replyUploading, setReplyUploading] = useState(false)
  const [saving, setSaving] = useState(false)

  const listUrl = adminMode ? '/api/ticket/admin/' : '/api/ticket/self'
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const closed = detail?.ticket?.status === 'closed'

  const loadDetail = useCallback(
    async (ref = ticketRef, forceAdmin = adminMode) => {
      const r = String(ref || '').trim()
      if (!r) return
      setDetailLoading(true)
      try {
        const res = await api.get(
          `${forceAdmin ? '/api/ticket/admin' : '/api/ticket/self'}/${encodeURIComponent(r)}`,
          { skipErrorHandler: true }
        )
        if (!res.data?.success) {
          throw new Error(res.data?.message || '加载工单详情失败')
        }
        const data = res.data.data
        if (!forceAdmin && data?.ticket?.user_unread) {
          await api.post(
            `/api/ticket/self/${encodeURIComponent(getRef(data.ticket))}/read`,
            {},
            { skipErrorHandler: true }
          )
          data.ticket.user_unread = false
          notifyTicketUnreadChanged()
        }
        setDetail(data)
        setReplyContent('')
        setReplyImages([])
      } catch (e) {
        showError(e)
      } finally {
        setDetailLoading(false)
      }
    },
    [adminMode, ticketRef]
  )

  const loadTickets = useCallback(
    async (targetPage = page) => {
      setLoading(true)
      try {
        const res = await api.get(listUrl, {
          params: {
            p: targetPage,
            page_size: PAGE_SIZE,
            status,
            keyword: keyword.trim(),
          },
          skipErrorHandler: true,
        })
        if (!res.data?.success) {
          throw new Error(res.data?.message || '加载工单失败')
        }
        const data = res.data.data || {}
        setTickets(Array.isArray(data.items) ? data.items : [])
        setTotal(Number(data.total || 0))
        setPage(Number(data.page || targetPage))
      } catch (e) {
        showError(e)
      } finally {
        setLoading(false)
      }
    },
    [keyword, listUrl, page, status]
  )

  useEffect(() => {
    if (admin) setActiveTab((x) => x || 'admin')
  }, [admin])
  const loadInitialTickets = useEffectEvent(() => {
    void loadTickets(1)
  })
  useEffect(() => {
    loadInitialTickets()
  }, [activeTab, status])
  useEffect(() => {
    if (ticketRef) loadDetail(ticketRef, adminMode)
    else setDetail(null)
  }, [ticketRef, adminMode, loadDetail])

  useEffect(() => {
    if (!createOpen || !adminMode || recipientSearch.trim().length < 1) {
      setRecipientUsers([])
      setRecipientLoading(false)
      return
    }
    setRecipientUsers([])
    setRecipientError('')
    setRecipientLoading(true)
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setRecipientLoading(true)
      try {
        const res = await api.get('/api/user/search', {
          params: { keyword: recipientSearch.trim(), p: 1, page_size: 8 },
          skipErrorHandler: true,
        })
        if (!res.data?.success) {
          throw new Error(res.data?.message || 'Request failed')
        }
        if (!cancelled) {
          setRecipientUsers(
            (res.data.data?.items || []).filter(
              (item) =>
                Number(user?.role) === ROLE.SUPER_ADMIN ||
                Number(item.role) < Number(user?.role)
            )
          )
        }
      } catch (error) {
        if (!cancelled) setRecipientError(resolveTicketErrorMessage(error))
      } finally {
        if (!cancelled) setRecipientLoading(false)
      }
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [adminMode, createOpen, recipientSearch, user?.role])

  const openTicket = (ticket) =>
    navigate({ to: `/ticket/${encodeURIComponent(getRef(ticket))}` })
  const backList = () => navigate({ to: '/ticket' })
  const refresh = async () => {
    await loadTickets(page)
    if (ticketRef) await loadDetail(ticketRef, adminMode)
  }

  const createTicket = async () => {
    if (createUploading) {
      return showError(t('图片上传中，请等待上传完成后再提交'))
    }
    if (!createForm.title.trim()) return showError(t('请输入标题'))
    if (!createForm.content.trim()) return showError(t('请输入问题描述'))
    if (adminMode && !recipientUser) return showError(t('Select a user first'))
    if (!isMeaningful(createForm.content)) {
      return showError(
        t(
          '工单内容至少 15 个有效字符，请描述清楚问题，不能使用纯数字、重复字符或占位内容'
        )
      )
    }
    setSaving(true)
    try {
      const res = await api.post(
        adminMode ? '/api/ticket/admin/' : '/api/ticket/self',
        {
          ...createForm,
          images: createImages,
          ...(adminMode ? { user_id: recipientUser.id } : {}),
        },
        { skipErrorHandler: true }
      )
      if (!res.data?.success) {
        throw new Error(res.data?.message || '创建工单失败')
      }
      showSuccess(t('工单已创建'))
      setCreateOpen(false)
      setCreateImages([])
      setCreateForm({
        title: '',
        category: 'general',
        priority: 'normal',
        content: '',
      })
      setRecipientUser(null)
      setRecipientSearch('')
      setActiveTab(adminMode ? 'admin' : 'self')
      await loadTickets(1)
      notifyTicketUnreadChanged()
      const ref = getRef(res.data.data?.ticket)
      if (ref) navigate({ to: `/ticket/${encodeURIComponent(ref)}` })
    } catch (e) {
      showError(e)
    } finally {
      setSaving(false)
    }
  }
  const sendReply = async () => {
    const ref = getRef(detail?.ticket)
    if (!ref || closed) return
    if (replyUploading) {
      return showError(t('图片上传中，请等待上传完成后再发送'))
    }
    if (!replyContent.trim()) return showError(t('请输入回复内容'))
    setSaving(true)
    try {
      const url = `${adminMode ? '/api/ticket/admin' : '/api/ticket/self'}/${encodeURIComponent(ref)}/reply`
      const res = await api.post(
        url,
        { content: replyContent.trim(), images: replyImages },
        { skipErrorHandler: true }
      )
      if (!res.data?.success) throw new Error(res.data?.message || '回复失败')
      showSuccess(t('已回复'))
      setDetail(res.data.data)
      setReplyContent('')
      setReplyImages([])
      await loadTickets(page)
      notifyTicketUnreadChanged()
    } catch (e) {
      showError(e)
    } finally {
      setSaving(false)
    }
  }
  const closeTicket = async () => {
    const ref = getRef(detail?.ticket)
    if (!ref) return
    setSaving(true)
    try {
      const res = await api.put(
        `/api/ticket/self/${encodeURIComponent(ref)}/close`,
        {},
        { skipErrorHandler: true }
      )
      if (!res.data?.success) throw new Error(res.data?.message || '关闭失败')
      showSuccess(t('工单已关闭'))
      await loadDetail(ref, false)
      await loadTickets(page)
      notifyTicketUnreadChanged()
    } catch (e) {
      showError(e)
    } finally {
      setSaving(false)
    }
  }
  const adminStatus = async (next) => {
    const ref = getRef(detail?.ticket)
    if (!ref) return
    setSaving(true)
    try {
      const res = await api.put(
        `/api/ticket/admin/${encodeURIComponent(ref)}/status`,
        { status: next },
        { skipErrorHandler: true }
      )
      if (!res.data?.success) {
        throw new Error(res.data?.message || '状态更新失败')
      }
      showSuccess(t('状态已更新'))
      await loadDetail(ref, true)
      await loadTickets(page)
      notifyTicketUnreadChanged()
    } catch (e) {
      showError(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className='text-foreground flex h-full min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4 md:p-6'>
      <div className='mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4'>
        <div className='border-border bg-card rounded-[6px] border p-4 shadow-sm'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='flex items-center gap-2'>
              <div className='bg-primary/10 text-primary flex h-10 w-10 items-center justify-center rounded-[6px]'>
                <MessageSquare size={20} />
              </div>
              <div>
                <h1 className='text-xl font-black'>
                  {t('Ticket Information')}
                </h1>
                <p className='text-muted-foreground text-xs'>
                  {t('有问题时可以创建工单并上传截图')}
                </p>
              </div>
            </div>
            <div className='grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center'>
              {admin && (
                <button
                  type='button'
                  className={`rounded-[6px] px-3 py-2 text-sm font-bold ${adminMode ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}
                  onClick={() => {
                    setActiveTab('admin')
                    backList()
                  }}
                >
                  {t('管理工单')}
                </button>
              )}
              <button
                type='button'
                className={`rounded-[6px] px-3 py-2 text-sm font-bold ${!adminMode ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}
                onClick={() => {
                  setActiveTab('self')
                  backList()
                }}
              >
                {t('我的工单')}
              </button>
              <button
                type='button'
                className='hover:bg-muted inline-flex items-center justify-center gap-2 rounded-[6px] border px-3 py-2 text-sm font-bold'
                onClick={refresh}
              >
                <RefreshCw size={15} />
                {t('刷新')}
              </button>
              <button
                type='button'
                className='bg-primary text-primary-foreground inline-flex items-center justify-center gap-2 rounded-[6px] px-3 py-2 text-sm font-bold'
                onClick={() => setCreateOpen(true)}
              >
                <Plus size={15} />
                {t('新建工单')}
              </button>
            </div>
          </div>
          <div className='mt-4 flex flex-wrap items-center gap-2'>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className='bg-background h-10 rounded-[6px] border px-3 text-sm font-semibold'
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {t(o.label)}
                </option>
              ))}
            </select>
            <div className='relative w-full min-w-0 flex-1 sm:min-w-64'>
              <Search
                size={15}
                className='text-muted-foreground absolute top-1/2 left-3 -translate-y-1/2'
              />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadTickets(1)}
                placeholder={
                  adminMode ? t('搜索 ID、标题、用户名') : t('搜索标题或 ID')
                }
                className='bg-background focus:ring-ring/30 h-10 w-full rounded-[6px] border pr-3 pl-9 text-sm outline-none focus:ring-2'
              />
            </div>
            <button
              type='button'
              onClick={() => loadTickets(1)}
              className='hover:bg-muted h-10 rounded-[6px] border px-4 text-sm font-bold'
            >
              {t('搜索')}
            </button>
            <span className='bg-muted text-muted-foreground ml-auto rounded-[5px] px-3 py-1 text-xs font-bold'>
              {t('当前结果')}: {total}
            </span>
          </div>
        </div>

        {!ticketRef ? (
          <div className='bg-card rounded-[6px] border shadow-sm'>
            <div className='flex flex-wrap items-center justify-between gap-3 border-b p-4'>
              <strong className='inline-flex items-center gap-2'>
                <Inbox size={17} />
                {adminMode ? t('管理工单列表') : t('我的工单列表')}
              </strong>
              <span className='text-muted-foreground text-sm'>
                {adminMode
                  ? t('点击工单即可进入处理')
                  : t('点击工单即可查看会话')}
              </span>
            </div>
            {tickets.length > 0 && (
              <div
                className={`bg-muted/30 text-muted-foreground hidden gap-3 border-b px-4 py-2 text-[11px] font-black tracking-wide uppercase md:grid ${adminMode ? 'md:grid-cols-[minmax(0,1.5fr)_120px_140px_140px_120px_160px]' : 'md:grid-cols-[minmax(0,1.5fr)_120px_140px_120px_160px]'}`}
              >
                <span>{t('主题')}</span>
                <span>{t('工单号')}</span>
                {adminMode && <span>{t('提交人')}</span>}
                <span>{t('分类')}</span>
                <span>{t('状态')}</span>
                <span>{t('最后更新')}</span>
              </div>
            )}
            {loading && tickets.length === 0 && (
              <div className='text-muted-foreground p-16 text-center'>
                {t('加载中...')}
              </div>
            )}
            {!loading && tickets.length === 0 && (
              <div className='text-muted-foreground p-16 text-center'>
                {t('暂无工单')}
              </div>
            )}
            {tickets.length > 0 && (
              <div className='divide-border divide-y'>
                {tickets.map((ticket) => {
                  const unread = adminMode
                    ? ticket.admin_unread
                    : ticket.user_unread
                  return (
                    <button
                      type='button'
                      key={ticket.id}
                      onClick={() => openTicket(ticket)}
                      className={`hover:bg-muted/50 grid w-full gap-3 p-4 text-left transition ${adminMode ? 'md:grid-cols-[minmax(0,1.5fr)_120px_140px_140px_120px_160px]' : 'md:grid-cols-[minmax(0,1.5fr)_120px_140px_120px_160px]'}`}
                    >
                      <div className='min-w-0'>
                        <div className='flex items-center gap-2'>
                          <strong className='truncate'>{ticket.title}</strong>
                          {unread && (
                            <span className='h-2.5 w-2.5 rounded-full bg-rose-500' />
                          )}
                        </div>
                        <div className='text-muted-foreground mt-1 text-xs'>
                          {t('进入回复列表')}
                        </div>
                      </div>
                      <div className='font-mono text-sm font-bold'>
                        {getRef(ticket)}
                      </div>
                      {adminMode && (
                        <div className='text-muted-foreground text-sm'>
                          {ticket.username || `UID ${ticket.user_id}`}
                        </div>
                      )}
                      <div className='text-muted-foreground text-sm'>
                        {categoryLabel(ticket.category, t)}
                      </div>
                      <div>
                        <StatusBadge status={ticket.status} t={t} />
                      </div>
                      <div className='text-muted-foreground text-sm'>
                        {formatTime(
                          ticket.last_reply_at ||
                            ticket.updated_at ||
                            ticket.created_at
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
            {total > 0 && (
              <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-3 border-t p-4 text-sm'>
                <span>
                  {t('共 {{total}} 个工单 · 第 {{page}}/{{totalPages}} 页', {
                    total,
                    page,
                    totalPages,
                  })}
                </span>
                <div className='flex gap-2'>
                  <button
                    type='button'
                    disabled={page <= 1}
                    onClick={() => loadTickets(page - 1)}
                    className='rounded-[6px] border px-3 py-1.5 disabled:opacity-50'
                  >
                    {t('上一页')}
                  </button>
                  <button
                    type='button'
                    disabled={page >= totalPages}
                    onClick={() => loadTickets(page + 1)}
                    className='rounded-[6px] border px-3 py-1.5 disabled:opacity-50'
                  >
                    {t('下一页')}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className='grid min-h-0 gap-4 xl:h-[calc(100dvh-170px)] xl:grid-cols-[minmax(0,1fr)_300px]'>
            <section className='bg-card flex min-h-0 flex-col overflow-hidden rounded-[6px] border shadow-sm'>
              <div className='flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center sm:justify-between'>
                <div className='flex flex-wrap items-center gap-2'>
                  <button
                    type='button'
                    className='hover:bg-muted inline-flex w-full items-center justify-center gap-2 rounded-[6px] border px-3 py-2 text-sm font-bold sm:w-auto'
                    onClick={backList}
                  >
                    <ArrowLeft size={16} />
                    {t('返回列表')}
                  </button>
                  {detail?.ticket ? (
                    <>
                      <StatusBadge status={detail.ticket.status} t={t} />
                      <PriorityBadge priority={detail.ticket.priority} t={t} />
                      <span className='text-muted-foreground rounded-[5px] border px-2.5 py-1 text-xs font-bold'>
                        {categoryLabel(detail.ticket.category, t)}
                      </span>
                    </>
                  ) : null}
                </div>
                <div className='grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap'>
                  {adminMode ? (
                    <>
                      <button
                        type='button'
                        disabled={closed}
                        onClick={() => adminStatus('processing')}
                        className='inline-flex items-center gap-2 rounded-[6px] border px-3 py-2 text-sm font-bold disabled:opacity-50'
                      >
                        <Clock3 size={15} />
                        {t('处理中')}
                      </button>
                      <button
                        type='button'
                        disabled={closed}
                        onClick={() => adminStatus('resolved')}
                        className='inline-flex items-center gap-2 rounded-[6px] border px-3 py-2 text-sm font-bold disabled:opacity-50'
                      >
                        <CircleDotDashed size={15} />
                        {t('完成')}
                      </button>
                      <button
                        type='button'
                        disabled={closed}
                        onClick={() => adminStatus('closed')}
                        className='inline-flex items-center gap-2 rounded-[6px] border px-3 py-2 text-sm font-bold disabled:opacity-50'
                      >
                        <CheckCircle2 size={15} />
                        {t('关闭工单')}
                      </button>
                    </>
                  ) : (
                    <button
                      type='button'
                      disabled={closed}
                      onClick={closeTicket}
                      className='rounded-[6px] border px-3 py-2 text-sm font-bold disabled:opacity-50'
                    >
                      {closed ? t('已关闭') : t('关闭工单')}
                    </button>
                  )}
                </div>
              </div>
              {detailLoading && (
                <div className='text-muted-foreground p-16 text-center'>
                  {t('加载中...')}
                </div>
              )}
              {!detailLoading && !detail?.ticket && (
                <div className='text-muted-foreground p-16 text-center'>
                  {t('请选择工单')}
                </div>
              )}
              {!detailLoading && detail?.ticket && (
                <>
                  <div className='border-b p-3'>
                    <div className='text-base font-black'>
                      {detail.ticket.title}
                    </div>
                  </div>
                  <TicketMessages detail={detail} user={user} t={t} />

                  <div className='shrink-0 border-t p-3'>
                    {closed ? (
                      <div className='bg-muted text-muted-foreground rounded-[6px] p-4 text-sm font-semibold'>
                        <CheckCircle2 size={16} className='mr-2 inline' />
                        {t('该工单已关闭')}
                      </div>
                    ) : (
                      <div className='space-y-2'>
                        <div className='flex flex-wrap items-center justify-between gap-2'>
                          <div className='flex flex-wrap items-center gap-2'>
                            <div className='text-sm font-black'>
                              {t('回复工单')}
                            </div>
                            <span
                              className={`rounded-[5px] border px-2 py-0.5 text-xs font-bold ${adminMode ? 'border-violet-500/25 bg-violet-500/10 text-violet-500' : 'border-blue-500/25 bg-blue-500/10 text-blue-500'}`}
                            >
                              {adminMode ? t('Operator reply') : t('补充说明')}
                            </span>
                          </div>
                          {adminMode && (
                            <select
                              value=''
                              onChange={(e) => {
                                const value = e.target.value
                                if (!value) return
                                setReplyContent((prev) =>
                                  prev.trim()
                                    ? `${prev.trim()}
${value}`
                                    : value
                                )
                              }}
                              className='bg-background focus:ring-ring/30 h-8 w-full min-w-[220px] rounded-[6px] border px-3 text-xs font-semibold outline-none focus:ring-2 sm:w-[320px]'
                            >
                              <option value=''>{t('常用回复')}</option>
                              {QUICK_REPLIES.map((r) => (
                                <option key={r} value={r}>
                                  {t(r)}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        <textarea
                          value={replyContent}
                          onChange={(e) => setReplyContent(e.target.value)}
                          placeholder={
                            adminMode
                              ? t('输入操作员回复内容')
                              : t('补充问题描述')
                          }
                          rows={3}
                          className='bg-background focus:ring-ring/30 h-20 max-h-20 min-h-20 w-full resize-none overflow-y-auto rounded-[6px] border p-3 text-sm outline-none focus:ring-2'
                        />
                        <ImageUploader
                          value={replyImages}
                          onChange={setReplyImages}
                          disabled={saving}
                          onUploadingChange={setReplyUploading}
                        />
                        <div className='flex flex-wrap items-center justify-between gap-3'>
                          <span className='text-muted-foreground text-xs font-semibold'>
                            {t(
                              '请勿上传任何隐私、密钥截图，图片上传至公共图床。'
                            )}
                          </span>
                          <button
                            type='button'
                            disabled={saving || replyUploading}
                            onClick={sendReply}
                            className='bg-primary text-primary-foreground inline-flex h-10 items-center gap-2 rounded-[6px] px-5 text-sm font-bold disabled:opacity-60'
                          >
                            <Send size={15} />
                            {replyUploading ? t('图片上传中') : t('发送回复')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
            <aside className='bg-card min-h-0 rounded-[6px] border p-3 shadow-sm xl:overflow-y-auto'>
              <div className='mb-4 flex items-center gap-2 font-black'>
                <ShieldCheck size={17} />
                {t('工单资料')}
              </div>
              {detail?.ticket ? (
                <div className='space-y-4 text-sm'>
                  <div className='bg-background rounded-[6px] border p-3'>
                    <div className='text-muted-foreground text-xs font-bold'>
                      {t('工单号')}
                    </div>
                    <div className='mt-1 font-mono text-lg font-black'>
                      {getRef(detail.ticket)}
                    </div>
                    <div className='mt-2 flex flex-wrap gap-2'>
                      <StatusBadge status={detail.ticket.status} t={t} />
                      <PriorityBadge priority={detail.ticket.priority} t={t} />
                    </div>
                  </div>
                  <div className='space-y-2'>
                    <div className='flex justify-between gap-3'>
                      <span className='text-muted-foreground'>{t('分类')}</span>
                      <b>{categoryLabel(detail.ticket.category, t)}</b>
                    </div>
                    <div className='flex justify-between gap-3'>
                      <span className='text-muted-foreground'>
                        {t('消息数')}
                      </span>
                      <b>
                        {Array.isArray(detail.messages)
                          ? detail.messages.length
                          : 0}
                      </b>
                    </div>
                    <div className='flex justify-between gap-3'>
                      <span className='text-muted-foreground'>
                        {t('提交人')}
                      </span>
                      <b>
                        {detail.ticket.username ||
                          `UID ${detail.ticket.user_id}`}
                      </b>
                    </div>
                    {adminMode && (
                      <div className='flex justify-between gap-3'>
                        <span className='text-muted-foreground'>
                          {t('用户分组')}
                        </span>
                        <b className='rounded-[5px] border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 text-violet-600 dark:text-violet-300'>
                          {formatUserGroupLabel(detail.user_group, t)}
                        </b>
                      </div>
                    )}
                    {adminMode && (
                      <div className='flex justify-between gap-3'>
                        <span className='text-muted-foreground'>
                          {t('当前余额')}
                        </span>
                        <b>{formatQuota(Number(detail.user_quota || 0))}</b>
                      </div>
                    )}
                    <div className='flex justify-between gap-3'>
                      <span className='text-muted-foreground'>
                        {t('创建时间')}
                      </span>
                      <b>{formatTime(detail.ticket.created_at)}</b>
                    </div>
                    <div className='flex justify-between gap-3'>
                      <span className='text-muted-foreground'>
                        {t('最后回复')}
                      </span>
                      <b>
                        {formatTime(
                          detail.ticket.last_reply_at ||
                            detail.ticket.updated_at
                        )}
                      </b>
                    </div>
                    {detail.ticket.closed_at > 0 && (
                      <div className='flex justify-between gap-3'>
                        <span className='text-muted-foreground'>
                          {t('关闭时间')}
                        </span>
                        <b>{formatTime(detail.ticket.closed_at)}</b>
                      </div>
                    )}
                  </div>

                  <div className='bg-background space-y-3 rounded-[6px] border p-3'>
                    <div className='text-muted-foreground text-xs font-black tracking-wide uppercase'>
                      {t('处理动作')}
                    </div>
                    {adminMode ? (
                      <div className='grid gap-2'>
                        <button
                          type='button'
                          disabled={
                            closed || detail.ticket.status === 'processing'
                          }
                          onClick={() => adminStatus('processing')}
                          className='hover:bg-muted inline-flex h-9 items-center justify-center gap-2 rounded-[6px] border px-3 text-sm font-bold disabled:opacity-50'
                        >
                          <Clock3 size={15} />
                          {t('标记处理中')}
                        </button>
                        <button
                          type='button'
                          disabled={
                            closed || detail.ticket.status === 'resolved'
                          }
                          onClick={() => adminStatus('resolved')}
                          className='hover:bg-muted inline-flex h-9 items-center justify-center gap-2 rounded-[6px] border px-3 text-sm font-bold disabled:opacity-50'
                        >
                          <CircleDotDashed size={15} />
                          {t('处理完成')}
                        </button>
                        <button
                          type='button'
                          disabled={closed}
                          onClick={() => adminStatus('closed')}
                          className='hover:bg-muted inline-flex h-9 items-center justify-center gap-2 rounded-[6px] border px-3 text-sm font-bold disabled:opacity-50'
                        >
                          <CheckCircle2 size={15} />
                          {t('关闭工单')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type='button'
                        disabled={closed}
                        onClick={closeTicket}
                        className='hover:bg-muted h-9 w-full rounded-[6px] border px-3 text-sm font-bold disabled:opacity-50'
                      >
                        {closed ? t('工单已关闭') : t('关闭工单')}
                      </button>
                    )}
                    <div className='bg-muted/40 text-muted-foreground rounded-[6px] p-3 text-xs leading-6 font-semibold'>
                      {t('关闭后系统会自动追加结束提示，10 天后自动清理。')}
                    </div>
                  </div>
                </div>
              ) : (
                <div className='text-muted-foreground text-sm'>
                  {t('选择工单后显示处理信息')}
                </div>
              )}
            </aside>
          </div>
        )}
      </div>
      {createOpen && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-background max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[6px] border p-5 shadow-2xl'>
            <div className='mb-4 flex items-center justify-between'>
              <h2 className='text-lg font-black'>{t('新建工单')}</h2>
              <button type='button' onClick={() => setCreateOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <div className='space-y-4'>
              {adminMode && (
                <div className='space-y-2'>
                  <input
                    value={recipientSearch}
                    onChange={(event) => {
                      setRecipientSearch(event.target.value)
                      setRecipientUser(null)
                    }}
                    placeholder={t('Search a user by ID, username or email')}
                    aria-label={t('Search a user by ID, username or email')}
                    className='bg-background h-10 w-full rounded-[6px] border px-3 text-sm'
                  />
                  {recipientUser ? (
                    <div className='bg-muted flex items-center justify-between rounded-[6px] px-3 py-2 text-sm'>
                      <span>
                        #{recipientUser.id} {recipientUser.username}
                        {recipientUser.email ? ` · ${recipientUser.email}` : ''}
                      </span>
                      <button
                        type='button'
                        onClick={() => setRecipientUser(null)}
                      >
                        {t('Change')}
                      </button>
                    </div>
                  ) : (
                    <div className='max-h-40 overflow-y-auto rounded-[6px] border'>
                      {recipientLoading && (
                        <p className='text-muted-foreground p-3 text-sm'>
                          {t('Loading...')}
                        </p>
                      )}
                      {!recipientLoading &&
                        recipientUsers.length > 0 &&
                        recipientUsers.map((item) => (
                          <button
                            key={item.id}
                            type='button'
                            onClick={() => setRecipientUser(item)}
                            className='hover:bg-muted flex w-full items-center justify-between px-3 py-2 text-left text-sm'
                          >
                            <span>{item.username || item.display_name}</span>
                            <span className='text-muted-foreground'>
                              #{item.id} {item.email}
                            </span>
                          </button>
                        ))}
                      {!recipientLoading && recipientError && (
                        <p
                          role='alert'
                          className='text-destructive p-3 text-sm'
                        >
                          {recipientError}
                        </p>
                      )}
                      {!recipientLoading &&
                        !recipientError &&
                        recipientUsers.length === 0 &&
                        recipientSearch.trim() && (
                          <p className='text-muted-foreground p-3 text-sm'>
                            {t('No matching users')}
                          </p>
                        )}
                    </div>
                  )}
                </div>
              )}
              <input
                value={createForm.title}
                onChange={(e) =>
                  setCreateForm({ ...createForm, title: e.target.value })
                }
                placeholder={t('请简短描述你的问题')}
                className='bg-background h-10 w-full rounded-[6px] border px-3 text-sm'
              />
              <div className='grid gap-3 sm:grid-cols-2'>
                <select
                  value={createForm.category}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, category: e.target.value })
                  }
                  className='bg-background h-10 rounded-[6px] border px-3 text-sm'
                >
                  {CATEGORY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {t(o.label)}
                    </option>
                  ))}
                </select>
                <select
                  value={createForm.priority}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, priority: e.target.value })
                  }
                  className='bg-background h-10 rounded-[6px] border px-3 text-sm'
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {t(o.label)}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                value={createForm.content}
                onChange={(e) =>
                  setCreateForm({ ...createForm, content: e.target.value })
                }
                placeholder={t(
                  '请写清楚出现问题的页面、操作步骤、报错信息。可以上传截图。'
                )}
                rows={6}
                className='bg-background h-40 max-h-40 min-h-40 w-full resize-none overflow-y-auto rounded-[6px] border p-3 text-sm'
              />
              <ImageUploader
                value={createImages}
                onChange={setCreateImages}
                disabled={saving}
                onUploadingChange={setCreateUploading}
              />
              <div className='flex justify-end gap-2'>
                <button
                  type='button'
                  onClick={() => setCreateOpen(false)}
                  className='rounded-[6px] border px-4 py-2 text-sm font-bold'
                >
                  {t('取消')}
                </button>
                <button
                  type='button'
                  disabled={saving || createUploading}
                  onClick={createTicket}
                  className='bg-primary text-primary-foreground rounded-[6px] px-4 py-2 text-sm font-bold disabled:opacity-60'
                >
                  {createUploading ? t('图片上传中') : t('提交工单')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
