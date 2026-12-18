import { useQuery } from '@tanstack/react-query'
import {
  Eye,
  FileCode2,
  LayoutTemplate,
  Mail,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Settings,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { HtmlContent } from '@/components/html-content'
import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { StatusBadge } from '@/components/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { MessageCategorySelect } from '@/features/site-message/category-select'
import { useSystemConfig } from '@/hooks/use-system-config'
import { api } from '@/lib/api'

import { previewMailBroadcastTargets } from './api'
import {
  loadPolishModelOptions,
  normalizePolishTokenOptions,
  type PolishTokenOption,
} from './polish-token-options'
import { useMailBroadcast } from './use-mail-broadcast'

const PAGE_SIZE = 10
const CUSTOM_TEMPLATE_KEY = 'mail_broadcast_custom_templates_v3'
const POLISH_CONFIG_KEY = 'mail_broadcast_polish_config_v2'

type DeliveryLanguage = 'auto' | 'zh' | 'en'
type MailCopy = {
  subject: string
  title: string
  subtitle: string
  body: string
  buttonText: string
  buttonUrl: string
}
type TemplatePreset = { id: string; name: string; tone: string; html: string }
type CustomTemplate = { name: string; html: string }
type PolishOption = {
  label?: string
  keywords?: string[]
  zh?: Partial<MailCopy>
  en?: Partial<MailCopy>
}

function isChineseLanguage(language?: string) {
  return String(language || '')
    .toLowerCase()
    .startsWith('zh')
}
function escapeHtml(value: string) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
function multilineHtml(value: string) {
  return escapeHtml(value).replaceAll('\n', '<br>')
}
function replaceVariables(template: string, values: Record<string, string>) {
  let output = template || ''
  for (const [key, value] of Object.entries(values)) {
    output = output.replaceAll(`{{${key}}}`, value)
  }
  return output
}
function createTemplateShell({
  color,
  accent,
  header,
}: {
  color: string
  accent: string
  header: string
}) {
  return `<!doctype html><html><body style="margin:0;background:#f3f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#172033"><div style="max-width:680px;margin:0 auto;padding:32px 14px"><div style="background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 18px 55px rgba(20,35,70,.12);border:1px solid #e8eef8"><div style="padding:28px 32px 26px;background:${color};color:#fff"><div style="display:flex;align-items:center;gap:14px"><img src="{{logo_url}}" alt="{{site_name}}" style="width:54px;height:54px;border-radius:14px;background:#fff;object-fit:cover"><div><div style="font-size:18px;font-weight:800">{{site_name}}</div><div style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;opacity:.88">${header}</div></div></div><h1 style="margin:28px 0 8px;font-size:30px;line-height:1.25;text-align:center">{{title}}</h1><div style="font-size:16px;line-height:1.7;text-align:center;opacity:.95">{{subtitle}}</div></div><div style="padding:34px;text-align:center"><div style="font-size:16px;line-height:1.9;color:#334155;text-align:left">{{body}}</div><div style="margin-top:30px;text-align:center">{{button_html}}</div><div style="margin-top:14px;font-size:12px;line-height:20px;color:#64748b;text-align:center">{{direct_link_label}}<a href="{{site_url}}" style="color:${accent}">{{site_url}}</a></div><div style="margin-top:30px;padding-top:22px;border-top:1px solid #eef2f7;color:#64748b;font-size:13px;line-height:1.7;text-align:center">{{footer_text}}</div></div></div></div></body></html>`
}
function safeLoadCustomTemplates(): CustomTemplate[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(CUSTOM_TEMPLATE_KEY) || '[]'
    )
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => ({
        name: String(item?.name || '').trim(),
        html: String(item?.html || ''),
      }))
      .filter((item) => item.name && item.html)
  } catch {
    return []
  }
}
function safeLoadPolishConfig(): { tokenId?: string; model?: string } {
  if (typeof window === 'undefined') return {}
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(POLISH_CONFIG_KEY) || '{}'
    )
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}
function extractJson(text: string): unknown {
  const raw = String(text || '').trim()
  try {
    return JSON.parse(raw)
  } catch {}
  const fenced =
    raw.match(/```json\s*([\s\S]*?)```/i) || raw.match(/```\s*([\s\S]*?)```/)
  if (fenced?.[1]) {
    try {
      return JSON.parse(fenced[1])
    } catch {}
  }
  const first = raw.indexOf('{')
  const last = raw.lastIndexOf('}')
  if (first >= 0 && last > first) {
    try {
      return JSON.parse(raw.slice(first, last + 1))
    } catch {}
  }
  return null
}
function formatTime(value?: number) {
  if (!value) return '-'
  const date = new Date(value * 1000)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString()
}

export function MailBroadcastPage() {
  const { t, i18n } = useTranslation()
  const { systemName, logo } = useSystemConfig()
  // The isolated preview cannot load loopback assets. Reuse the site logo as
  // a small image in the preview and keep the configured URL for delivery.
  const previewLogo = useQuery({
    queryKey: ['mail-preview-logo', logo],
    enabled: Boolean(logo),
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const url = new URL(logo, document.baseURI)
      if (url.origin !== window.location.origin) return logo
      const image = new Image()
      image.src = url.href
      await image.decode()
      const canvas = document.createElement('canvas')
      const scale = Math.min(
        1,
        108 / Math.max(image.naturalWidth, image.naturalHeight)
      )
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const context = canvas.getContext('2d')
      if (!context) return logo
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL()
    },
  })
  const polishOptionsRequest = useRef(0)

  const defaultZh = useMemo<MailCopy>(
    () => ({
      subject: '重要公告通知',
      title: '重要公告通知',
      subtitle: '您好，{{name}}，这里有一条需要您了解的重要信息。',
      body: '请在这里编辑公告正文，可说明变更内容、影响范围、开始时间以及用户需要注意的事项。',
      buttonText: '查看详情',
      buttonUrl: '',
    }),
    []
  )
  const defaultEn = useMemo<MailCopy>(
    () => ({
      subject: 'Important Service Notice',
      title: 'Important Service Notice',
      subtitle: 'Hello {{name}}, here is an important update for your account.',
      body: 'Edit the announcement body here. You can include the change details, effective time, and any action users should take.',
      buttonText: 'View Details',
      buttonUrl: '',
    }),
    []
  )
  const builtInTemplates = useMemo<TemplatePreset[]>(
    () => [
      {
        id: 'builtin-blue',
        name: t('Blue official notice'),
        tone: t('Clean official announcement'),
        html: createTemplateShell({
          color: '#2563eb',
          accent: '#2563eb',
          header: t('Official notice'),
        }),
      },
      {
        id: 'builtin-green',
        name: t('Green service notice'),
        tone: t('Service update with a steady tone'),
        html: createTemplateShell({
          color: '#16a34a',
          accent: '#16a34a',
          header: t('Service notice'),
        }),
      },
      {
        id: 'builtin-purple',
        name: t('Purple campaign notice'),
        tone: t('Promotional account announcement'),
        html: createTemplateShell({
          color: '#7c3aed',
          accent: '#7c3aed',
          header: t('Account notice'),
        }),
      },
      {
        id: 'builtin-orange',
        name: t('Orange important reminder'),
        tone: t('High priority reminder'),
        html: createTemplateShell({
          color: '#f97316',
          accent: '#ea580c',
          header: t('Important reminder'),
        }),
      },
    ],
    [t]
  )
  const polishConfig = useMemo(() => safeLoadPolishConfig(), [])

  const [activeTab, setActiveTab] = useState<'publish' | 'configuration'>(
    'publish'
  )
  const [mode, setMode] = useState('all')
  const [idsText, setIdsText] = useState('')
  const [idFrom, setIdFrom] = useState('')
  const [idTo, setIdTo] = useState('')
  const [recentDays, setRecentDays] = useState('30')
  const [skipZeroBalance, setSkipZeroBalance] = useState(false)
  const [sendEmail, setSendEmail] = useState(false)
  const [sendSiteMessage, setSendSiteMessage] = useState(false)
  const [inboxCategory, setInboxCategory] = useState('announcement')
  const [deliveryLanguage, setDeliveryLanguage] =
    useState<DeliveryLanguage>('auto')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [zhCopy, setZhCopy] = useState<MailCopy>(defaultZh)
  const [enCopy, setEnCopy] = useState<MailCopy>(defaultEn)
  const [customTemplates, setCustomTemplates] = useState<CustomTemplate[]>(() =>
    safeLoadCustomTemplates()
  )
  const [selectedTemplateId, setSelectedTemplateId] = useState('builtin-blue')
  const [templateName, setTemplateName] = useState(t('My mail template'))
  const [templateHtml, setTemplateHtml] = useState(() =>
    createTemplateShell({
      color: '#2563eb',
      accent: '#2563eb',
      header: 'Official Notice',
    })
  )
  const [polishToken, setPolishToken] = useState(polishConfig.tokenId || '')
  const [polishModel, setPolishModel] = useState(polishConfig.model || '')
  const [polishKeywords, setPolishKeywords] = useState('')
  const [tokens, setTokens] = useState<PolishTokenOption[]>([])
  const [models, setModels] = useState<string[]>([])
  const [polishLoading, setPolishLoading] = useState(false)
  const [polishResults, setPolishResults] = useState<PolishOption[]>([])
  const broadcast = useMailBroadcast()
  const delivery = broadcast.result

  const siteName = systemName || 'Website'
  const siteUrl = typeof window === 'undefined' ? '' : window.location.origin
  let resolvedLanguage: 'zh' | 'en' = 'en'
  if (deliveryLanguage === 'auto') {
    resolvedLanguage = isChineseLanguage(i18n.language) ? 'zh' : 'en'
  } else {
    resolvedLanguage = deliveryLanguage
  }
  const currentCopy = resolvedLanguage === 'zh' ? zhCopy : enCopy
  const demoName = resolvedLanguage === 'zh' ? t('Demo user') : 'Demo User'
  const templateOptions = useMemo(
    () => [
      ...builtInTemplates.map((item) => ({
        key: item.id,
        name: item.name,
        html: item.html,
        builtin: true,
      })),
      ...customTemplates.map((item) => ({
        key: `custom:${item.name}`,
        name: item.name,
        html: item.html,
        builtin: false,
      })),
    ],
    [builtInTemplates, customTemplates]
  )

  const renderEmailHtml = useCallback(
    (copy: MailCopy, mode: 'preview' | 'send') => {
      const hasButtonUrl = Boolean(copy.buttonUrl.trim())
      let directLinkLabel = ''
      if (hasButtonUrl) {
        directLinkLabel =
          resolvedLanguage === 'zh'
            ? '如按钮无法点击，请直接访问：'
            : 'If the button does not work, visit: '
      }
      const footerText =
        resolvedLanguage === 'zh'
          ? `本邮件由 ${siteName} 自动发送，请勿直接回复。`
          : `This email was sent automatically by ${siteName}. Please do not reply directly.`
      let html = replaceVariables(templateHtml, {
        subject: escapeHtml(copy.subject),
        title: escapeHtml(copy.title),
        subtitle: escapeHtml(copy.subtitle),
        body: multilineHtml(copy.body),
        button: hasButtonUrl ? escapeHtml(copy.buttonText) : '',
        button_text: hasButtonUrl ? escapeHtml(copy.buttonText) : '',
        button_html: hasButtonUrl
          ? `<a href="${escapeHtml(copy.buttonUrl.trim())}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:14px 28px;border-radius:999px;font-weight:800;min-width:168px">${escapeHtml(copy.buttonText)}</a>`
          : '',
        direct_link_label: directLinkLabel,
        fallback_label: directLinkLabel,
        footer: footerText,
        footer_text: footerText,
        site_name: escapeHtml(siteName),
        site_url: hasButtonUrl ? siteUrl : '',
        logo_url: escapeHtml(
          (mode === 'preview' ? previewLogo.data : logo) || ''
        ),
      })
      if (mode === 'preview') {
        html = html.replaceAll('{{name}}', escapeHtml(demoName))
      }
      return html
    },
    [
      demoName,
      logo,
      previewLogo.data,
      resolvedLanguage,
      siteName,
      siteUrl,
      templateHtml,
    ]
  )

  const renderInboxHtml = useCallback(
    (copy: MailCopy, mode: 'preview' | 'send') => {
      let subtitle = escapeHtml(copy.subtitle)
      if (mode === 'preview') {
        subtitle = subtitle.replaceAll('{{name}}', escapeHtml(demoName))
      }
      const buttonHtml = copy.buttonUrl.trim()
        ? `<div style="margin-top:26px;text-align:center"><a href="${escapeHtml(copy.buttonUrl.trim())}" style="display:inline-block;border-radius:999px;background:#2563eb;color:#fff;text-decoration:none;padding:11px 22px;font-weight:700">${escapeHtml(copy.buttonText)}</a></div>`
        : ''
      return `<article style="padding:20px 4px;line-height:1.85;color:#334155"><h1 style="margin:0 0 10px;color:#111827;font-size:24px;line-height:1.35;text-align:center">${escapeHtml(copy.title)}</h1><p style="margin:0 auto 18px;max-width:760px;color:#64748b;text-align:center">${subtitle}</p><div style="height:1px;background:#e5e7eb;margin:0 auto 22px;max-width:88%"></div><div style="white-space:normal">${multilineHtml(copy.body)}</div>${buttonHtml}</article>`
    },
    [demoName]
  )

  const previewHtml = useMemo(
    () => renderEmailHtml(currentCopy, 'preview'),
    [currentCopy, renderEmailHtml]
  )
  const siteMessagePreviewHtml = useMemo(
    () => renderInboxHtml(currentCopy, 'preview'),
    [currentCopy, renderInboxHtml]
  )

  const previewParams = useMemo(
    () => ({
      mode,
      ids_text: idsText,
      id_from: Number(idFrom || 0),
      id_to: Number(idTo || 0),
      recent_days: Number(recentDays || 30),
      skip_zero_balance: skipZeroBalance && sendEmail,
      p: page,
      page_size: pageSize,
    }),
    [
      mode,
      idsText,
      idFrom,
      idTo,
      recentDays,
      skipZeroBalance,
      sendEmail,
      page,
      pageSize,
    ]
  )

  const previewQuery = useQuery({
    queryKey: ['mail-broadcast-targets', previewParams],
    queryFn: () => previewMailBroadcastTargets(previewParams),
  })
  const total = Number(previewQuery.data?.data?.count || 0)
  const targets = previewQuery.data?.data?.preview || []
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  let emptyRecipientsMessage = t('No recipients matched')
  if (previewQuery.isFetching) {
    emptyRecipientsMessage = t('Loading recipients...')
  } else if (previewQuery.isError) {
    emptyRecipientsMessage = t('Unable to load recipients')
  }

  const saveCustomTemplates = useCallback((items: CustomTemplate[]) => {
    setCustomTemplates(items)
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CUSTOM_TEMPLATE_KEY, JSON.stringify(items))
    }
  }, [])

  const loadPolishOptions = useCallback(async () => {
    const requestVersion = ++polishOptionsRequest.current
    setModels([])
    try {
      const tokenRes = await api.get('/api/token/?p=0&page_size=100&size=100')
      if (requestVersion !== polishOptionsRequest.current) return
      if (!tokenRes.data?.success) throw new Error(tokenRes.data?.message)
      const tokenList = normalizePolishTokenOptions(tokenRes.data?.data)
      setTokens(tokenList)
      const { token, models: modelList } = await loadPolishModelOptions(
        tokenList,
        polishToken,
        async (tokenId) => {
          const response = await api.get<{ data: { id: string }[] }>(
            '/api/user/mail_broadcast/polish/models',
            {
              params: { token_id: tokenId },
              headers: { 'X-Polish-Token-ID': String(tokenId) },
            }
          )
          return response.data.data.map((item) => item.id)
        }
      )
      if (requestVersion !== polishOptionsRequest.current) return
      setPolishToken(token ? String(token.id) : '')
      setModels(modelList)
      if (modelList.length > 0) {
        setPolishModel((current) =>
          modelList.includes(current)
            ? current
            : modelList.find((item) =>
                /gpt|claude|gemini|deepseek|qwen/i.test(item)
              ) || modelList[0]
        )
      } else {
        setPolishModel('')
      }
    } catch {
      if (requestVersion !== polishOptionsRequest.current) return
      setModels([])
      setPolishModel('')
      toast.error(t('Failed to load tokens or models'))
    }
  }, [polishToken, t])

  useEffect(() => {
    loadPolishOptions()
    return () => {
      polishOptionsRequest.current += 1
    }
  }, [loadPolishOptions])

  const updateCopy = (
    lang: 'zh' | 'en',
    field: keyof MailCopy,
    value: string
  ) => {
    if (lang === 'zh') setZhCopy((prev) => ({ ...prev, [field]: value }))
    else setEnCopy((prev) => ({ ...prev, [field]: value }))
  }
  const handleTemplateSelect = (value: string) => {
    const selected = templateOptions.find((item) => item.key === value)
    if (!selected) return
    setSelectedTemplateId(value)
    setTemplateHtml(selected.html)
    if (!selected.builtin) setTemplateName(selected.name)
    toast.success(t('Template applied'))
  }
  const handleSaveTemplate = () => {
    const name = templateName.trim()
    if (!name) {
      toast.error(t('Template name is required'))
      return
    }
    const next = [
      ...customTemplates.filter((item) => item.name !== name),
      { name, html: templateHtml },
    ]
    saveCustomTemplates(next)
    setSelectedTemplateId(`custom:${name}`)
    toast.success(t('Template saved and applied'))
  }
  const handleResetTemplate = () => {
    const first = builtInTemplates[0]
    setSelectedTemplateId(first.id)
    setTemplateHtml(first.html)
    toast.success(t('Built-in template restored'))
  }
  const handleSavePolishConfig = () => {
    if (!polishToken || !polishModel || !models.includes(polishModel)) {
      toast.error(t('Select a token and model first'))
      return
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(
        POLISH_CONFIG_KEY,
        JSON.stringify({ tokenId: polishToken, model: polishModel })
      )
    }
    toast.success(t('Configuration saved'))
  }
  const requestPolishCompletion = async (prompt: string, tokenId: string) => {
    const payload = {
      model: polishModel,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      stream: false,
    }
    const response = await api.post(
      '/api/user/mail_broadcast/polish',
      payload,
      {
        headers: { 'X-Polish-Token-ID': tokenId },
        skipBusinessError: true,
        skipErrorHandler: true,
      }
    )
    const data = response.data
    if (data?.error) throw new Error(data.error.message || t('Polish failed'))
    return data
  }
  const handlePolish = async () => {
    if (!polishToken || !polishModel || !models.includes(polishModel)) {
      toast.error(t('Select a token and model first'))
      return
    }
    setPolishLoading(true)
    try {
      const prompt = `You are a professional bilingual notification editor for an API platform. Do not mention AI, artificial intelligence, robots, emojis, or a China-local marketing tone. Based on the current content and optional keywords, generate at least 3 polished options and translate every option into English.

Return JSON only, no markdown. Required shape:
{"items":[{"label":"Option 1","keywords":["keyword 1","keyword 2","keyword 3"],"zh":{"subject":"邮件标题","title":"主标题","subtitle":"副标题","body":"正文内容","buttonText":"按钮文字","buttonUrl":"https://example.com"},"en":{"subject":"Email subject","title":"Main title","subtitle":"Subtitle","body":"Body content","buttonText":"Button text","buttonUrl":"https://example.com"}}]}

Requirements:
1. Return 3 or more items.
2. Every item must include at least 3 keywords.
3. Chinese copy should be clean and professional.
4. English copy should use a global SaaS/API-platform tone, not a literal translation.
5. Generate subject, main title, subtitle, body, and button text.

Current Chinese:
subject=${zhCopy.subject}
title=${zhCopy.title}
subtitle=${zhCopy.subtitle}
body=${zhCopy.body}
button=${zhCopy.buttonText}
buttonUrl=${zhCopy.buttonUrl || 'none'}

Current English:
subject=${enCopy.subject}
title=${enCopy.title}
subtitle=${enCopy.subtitle}
body=${enCopy.body}
button=${enCopy.buttonText}
buttonUrl=${enCopy.buttonUrl || 'none'}

User keywords: ${polishKeywords || 'none'}`
      const data = await requestPolishCompletion(prompt, String(polishToken))
      const parsed = extractJson(
        String(data?.choices?.[0]?.message?.content || '')
      ) as { items?: PolishOption[] } | PolishOption[] | null
      let items: PolishOption[] = []
      if (Array.isArray(parsed)) {
        items = parsed
      } else if (parsed && Array.isArray(parsed.items)) {
        items = parsed.items
      }
      if (items.length === 0) throw new Error(t('Polish result is empty'))
      setPolishResults(items)
      toast.success(t('Polish completed'))
    } catch (error) {
      const responseData = (
        error as {
          response?: {
            data?: {
              error?: { message?: string; code?: string }
              message?: string
            }
          }
        }
      )?.response?.data
      if (responseData?.error?.code === 'api_calls_paused') {
        toast.error(
          t(
            'API calls are paused in system settings. Turn off Pause API calls to use polishing.'
          )
        )
        return
      }
      const message =
        responseData?.error?.message ||
        responseData?.message ||
        (error instanceof Error ? error.message : '')
      toast.error(message || t('Polish failed'))
    } finally {
      setPolishLoading(false)
    }
  }
  const applyPolish = (item: PolishOption) => {
    setZhCopy((prev) => ({ ...prev, ...item.zh }))
    setEnCopy((prev) => ({ ...prev, ...item.en }))
    toast.success(t('Polish result applied'))
  }
  const handleSend = () => {
    if (!sendEmail && !sendSiteMessage) {
      toast.error(t('Select at least one delivery channel'))
      return
    }
    const subject = currentCopy.subject.trim()
    const content = renderEmailHtml(currentCopy, 'send').trim()
    if (!subject || !content) {
      toast.error(t('Subject and content are required'))
      return
    }
    broadcast.send({
      mode,
      ids_text: idsText,
      id_from: Number(idFrom || 0),
      id_to: Number(idTo || 0),
      recent_days: Number(recentDays || 30),
      skip_zero_balance: skipZeroBalance && sendEmail,
      subject,
      content,
      is_html: true,
      inbox_category: sendSiteMessage ? inboxCategory : undefined,
      inbox_subject_zh: zhCopy.subject,
      inbox_content_zh: renderInboxHtml(zhCopy, 'send'),
      inbox_subject_en: enCopy.subject,
      inbox_content_en: renderInboxHtml(enCopy, 'send'),
      send_email: sendEmail,
      send_site_message: sendSiteMessage,
    })
  }
  const renderCopyEditor = (lang: 'zh' | 'en') => {
    const copy = lang === 'zh' ? zhCopy : enCopy
    return (
      <div className='space-y-3'>
        <div className='grid gap-3 md:grid-cols-2'>
          <div className='space-y-2'>
            <Label>{t('Email subject')}</Label>
            <Input
              value={copy.subject}
              onChange={(event) =>
                updateCopy(lang, 'subject', event.target.value)
              }
            />
          </div>
          <div className='space-y-2'>
            <Label>{t('Main title')}</Label>
            <Input
              value={copy.title}
              onChange={(event) =>
                updateCopy(lang, 'title', event.target.value)
              }
            />
          </div>
        </div>
        <div className='space-y-2'>
          <Label>{t('Subtitle')}</Label>
          <Input
            value={copy.subtitle}
            onChange={(event) =>
              updateCopy(lang, 'subtitle', event.target.value)
            }
          />
        </div>
        <div className='space-y-2'>
          <Label>{t('Body content')}</Label>
          <Textarea
            className='min-h-36 resize-y'
            value={copy.body}
            onChange={(event) => updateCopy(lang, 'body', event.target.value)}
          />
        </div>
        <div className='space-y-2'>
          <Label>{t('Button text')}</Label>
          <Input
            value={copy.buttonText}
            onChange={(event) =>
              updateCopy(lang, 'buttonText', event.target.value)
            }
          />
        </div>
        <div className='space-y-2'>
          <Label>{t('Button URL')}</Label>
          <Input
            value={copy.buttonUrl}
            onChange={(event) =>
              updateCopy(lang, 'buttonUrl', event.target.value)
            }
            placeholder='https://example.com'
          />
        </div>
      </div>
    )
  }
  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Mail Broadcast')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(
          'Send email notifications, platform messages, or both to selected users.'
        )}
      </SectionPageLayout.Description>
      <SectionPageLayout.Actions>
        <Button
          variant='outline'
          className='w-full sm:w-auto'
          onClick={() => previewQuery.refetch()}
          disabled={previewQuery.isFetching}
        >
          <RefreshCw className='size-4' />
          {t('Refresh recipients')}
        </Button>
        <Button
          className='w-full sm:w-auto'
          onClick={handleSend}
          disabled={broadcast.busy}
        >
          <Send className='size-4' />
          {t('Send broadcast')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        {broadcast.unknown || broadcast.missing ? (
          <div
            role='alert'
            className='mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm'
          >
            <span>
              {broadcast.unknown
                ? t(
                    'Unable to confirm delivery. Check the status before sending again.'
                  )
                : t('Broadcast not found. No messages were resent.')}
            </span>
            <Button
              size='sm'
              variant='outline'
              disabled={broadcast.checking}
              onClick={() => void broadcast.check()}
            >
              <RefreshCw className='size-4' />
              {t('Check status')}
            </Button>
          </div>
        ) : null}
        {delivery ? (
          <Card className='mb-4' role='status' aria-live='polite'>
            <CardContent className='space-y-3 text-sm tabular-nums'>
              <div className='flex flex-wrap items-center gap-2'>
                <strong className='font-semibold'>
                  {broadcast.busy
                    ? t('Delivery progress')
                    : t('Last delivery result')}
                </strong>
                {delivery.status === 'pending' ? (
                  <StatusBadge
                    type='badge'
                    variant='warning'
                    label={t('Queued')}
                    copyable={false}
                  />
                ) : null}
                {delivery.status === 'running' ? (
                  <span className='text-muted-foreground'>
                    {delivery.processed} / {delivery.matched}
                  </span>
                ) : null}
                {delivery.status === 'failed' ? (
                  <span className='text-destructive'>
                    {t(delivery.message || 'Failed to send broadcast')}
                  </span>
                ) : null}
              </div>
              {delivery.status === 'running' && delivery.matched > 0 ? (
                <Progress
                  aria-label={t('Delivery progress')}
                  value={((delivery.processed || 0) * 100) / delivery.matched}
                />
              ) : null}
              <div className='text-muted-foreground flex flex-wrap gap-x-5 gap-y-1'>
                <span>
                  {t('Matched')} {delivery.matched}
                </span>
                <span>
                  {t('Mail success')} {delivery.sent}
                </span>
                <span>
                  {t('Platform messages')} {delivery.site_message_sent}
                </span>
                <span>
                  {t('Skipped')} {delivery.skipped}
                </span>
                <span
                  className={delivery.failed ? 'text-destructive' : undefined}
                >
                  {t('Failed')} {delivery.failed}
                </span>
              </div>
              {delivery.failures?.length ? (
                <details>
                  <summary className='text-destructive cursor-pointer'>
                    {t('Failed recipients')} ({delivery.failures.length}/
                    {delivery.failed})
                  </summary>
                  <ul className='mt-2 grid gap-1 sm:grid-cols-2 md:grid-cols-3'>
                    {delivery.failures.map((failure) => (
                      <li key={failure}>
                        {failure
                          .replace(' · email', ` · ${t('Email')}`)
                          .replace(' · inbox', ` · ${t('Platform messages')}`)}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
        <Tabs
          value={activeTab}
          onValueChange={(value) =>
            setActiveTab(value as 'publish' | 'configuration')
          }
        >
          <TabsList className='mb-4 max-w-full overflow-x-auto'>
            <TabsTrigger value='publish'>
              <Send className='size-4' />
              {t('Publish content')}
            </TabsTrigger>
            <TabsTrigger value='configuration'>
              <Settings className='size-4' />
              {t('Configuration')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value='publish' className='space-y-4'>
            <div className='grid min-w-0 gap-4 xl:grid-cols-[380px_1fr]'>
              <div className='space-y-4'>
                <Card>
                  <CardHeader>
                    <CardTitle className='flex items-center gap-2'>
                      <MessageSquare className='text-primary size-5' />
                      {t('Delivery channels')}
                    </CardTitle>
                    <CardDescription>
                      {t(
                        'Choose email, platform message, or both. They are delivered independently.'
                      )}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className='space-y-3'>
                    <label className='flex cursor-pointer items-center gap-3 rounded-xl border p-3'>
                      <Checkbox
                        checked={sendEmail}
                        onCheckedChange={(value) =>
                          setSendEmail(Boolean(value))
                        }
                      />
                      <Mail className='text-primary size-4' />
                      <span className='font-medium'>{t('Send email')}</span>
                    </label>
                    <label className='flex cursor-pointer items-center gap-3 rounded-xl border p-3'>
                      <Checkbox
                        checked={sendSiteMessage}
                        onCheckedChange={(value) =>
                          setSendSiteMessage(Boolean(value))
                        }
                      />
                      <MessageSquare className='text-primary size-4' />
                      <span className='font-medium'>
                        {t('Send platform message')}
                      </span>
                    </label>
                    {sendSiteMessage && (
                      <MessageCategorySelect
                        value={inboxCategory}
                        onChange={setInboxCategory}
                      />
                    )}
                    <Separator />
                    <div className='space-y-2'>
                      <Label>{t('Email language')}</Label>
                      <RadioGroup
                        value={deliveryLanguage}
                        onValueChange={(value) =>
                          setDeliveryLanguage(value as DeliveryLanguage)
                        }
                        className='grid gap-2'
                      >
                        <div className='flex items-center gap-2'>
                          <RadioGroupItem value='auto' id='mail-lang-auto' />
                          <Label
                            htmlFor='mail-lang-auto'
                            className='cursor-pointer'
                          >
                            {t('Follow current interface language')}
                          </Label>
                        </div>
                        <div className='flex items-center gap-2'>
                          <RadioGroupItem value='zh' id='mail-lang-zh' />
                          <Label
                            htmlFor='mail-lang-zh'
                            className='cursor-pointer'
                          >
                            {t('Chinese copy')}
                          </Label>
                        </div>
                        <div className='flex items-center gap-2'>
                          <RadioGroupItem value='en' id='mail-lang-en' />
                          <Label
                            htmlFor='mail-lang-en'
                            className='cursor-pointer'
                          >
                            {t('English copy')}
                          </Label>
                        </div>
                      </RadioGroup>
                      <p className='text-muted-foreground text-xs'>
                        {t(
                          'Chinese and Traditional Chinese use the Chinese content; other languages use the English content.'
                        )}
                      </p>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className='flex items-center gap-2'>
                      <Users className='text-primary size-5' />
                      {t('Recipient range')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className='space-y-4'>
                    <div className='space-y-2'>
                      <Label>{t('Range type')}</Label>
                      <Select
                        value={mode}
                        onValueChange={(value) => {
                          setMode(String(value))
                          setPage(1)
                        }}
                      >
                        <SelectTrigger className='w-full'>
                          <SelectValue>
                            {
                              {
                                all: t('All users'),
                                ids: t('Specific IDs'),
                                range: t('ID range'),
                                recent: t('Recently active users'),
                              }[mode]
                            }
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            <SelectItem value='all'>
                              {t('All users')}
                            </SelectItem>
                            <SelectItem value='ids'>
                              {t('Specific IDs')}
                            </SelectItem>
                            <SelectItem value='range'>
                              {t('ID range')}
                            </SelectItem>
                            <SelectItem value='recent'>
                              {t('Recently active users')}
                            </SelectItem>
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                    {mode === 'ids' ? (
                      <div className='space-y-2'>
                        <Label htmlFor='mail-recipient-ids'>
                          {t('User IDs')}
                        </Label>
                        <Textarea
                          id='mail-recipient-ids'
                          value={idsText}
                          onChange={(event) => {
                            setIdsText(event.target.value)
                            setPage(1)
                          }}
                          className='h-28 resize-y'
                          placeholder='1, 2, 1000-3000'
                        />
                      </div>
                    ) : null}
                    {mode === 'range' ? (
                      <div className='grid grid-cols-2 gap-3'>
                        <div className='space-y-2'>
                          <Label htmlFor='mail-recipient-from'>
                            {t('Start ID')}
                          </Label>
                          <Input
                            id='mail-recipient-from'
                            value={idFrom}
                            onChange={(event) => {
                              setIdFrom(event.target.value)
                              setPage(1)
                            }}
                          />
                        </div>
                        <div className='space-y-2'>
                          <Label htmlFor='mail-recipient-to'>
                            {t('End ID')}
                          </Label>
                          <Input
                            id='mail-recipient-to'
                            value={idTo}
                            onChange={(event) => {
                              setIdTo(event.target.value)
                              setPage(1)
                            }}
                          />
                        </div>
                      </div>
                    ) : null}
                    {mode === 'recent' ? (
                      <div className='space-y-2'>
                        <Label>{t('Active within days')}</Label>
                        <Input
                          value={recentDays}
                          onChange={(event) => {
                            setRecentDays(event.target.value)
                            setPage(1)
                          }}
                        />
                      </div>
                    ) : null}
                    <label className='flex cursor-pointer items-center gap-2 rounded-xl border p-3'>
                      <Checkbox
                        checked={skipZeroBalance}
                        onCheckedChange={(value) =>
                          setSkipZeroBalance(Boolean(value))
                        }
                      />
                      <span>
                        {t(
                          'Skip users with zero or negative balance for email'
                        )}
                      </span>
                    </label>
                    <div className='bg-muted rounded-xl p-3 text-sm'>
                      <div className='font-semibold'>
                        {t('Matched recipients')}: {total}
                      </div>
                      <div className='text-muted-foreground mt-1'>
                        {t(
                          'Recipient preview updates automatically after the range changes.'
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
              <div className='space-y-4'>
                <Card>
                  <CardHeader>
                    <CardTitle className='flex items-center gap-2'>
                      <Sparkles className='text-primary size-5' />
                      {t('Visual content editor')}
                    </CardTitle>
                    <CardDescription>
                      {t(
                        'Edit Chinese and English content separately. Platform messages always keep both versions.'
                      )}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Tabs defaultValue='zh'>
                      <TabsList className='max-w-full overflow-x-auto'>
                        <TabsTrigger value='zh'>
                          {t('Chinese copy')}
                        </TabsTrigger>
                        <TabsTrigger value='en'>
                          {t('English copy')}
                        </TabsTrigger>
                        <TabsTrigger value='polish'>{t('Polish')}</TabsTrigger>
                      </TabsList>
                      <TabsContent value='zh' className='mt-4'>
                        {renderCopyEditor('zh')}
                      </TabsContent>
                      <TabsContent value='en' className='mt-4'>
                        {renderCopyEditor('en')}
                      </TabsContent>
                      <TabsContent value='polish' className='mt-4 space-y-4'>
                        <div className='grid gap-3 md:grid-cols-[1fr_auto]'>
                          <Textarea
                            className='min-h-24 resize-y'
                            value={polishKeywords}
                            onChange={(event) =>
                              setPolishKeywords(event.target.value)
                            }
                            placeholder={t(
                              'Enter polishing keywords, one or more per line'
                            )}
                          />
                          <Button
                            variant='violet'
                            onClick={handlePolish}
                            disabled={
                              polishLoading || !models.includes(polishModel)
                            }
                          >
                            <Wand2 className='size-4' />
                            {t('Polish')}
                          </Button>
                        </div>
                        <p className='text-muted-foreground text-sm'>
                          {t(
                            'Polish will generate at least three bilingual options and extract keywords for each option.'
                          )}
                        </p>
                        {polishResults.length > 0 ? (
                          <div className='grid gap-3'>
                            {polishResults.map((item, index) => (
                              <Card key={JSON.stringify(item)}>
                                <CardHeader className='pb-3'>
                                  <div className='flex items-start justify-between gap-3'>
                                    <div>
                                      <CardTitle className='text-base'>
                                        {item.label ||
                                          t('Option {{index}}', {
                                            index: index + 1,
                                          })}
                                      </CardTitle>
                                      <CardDescription>
                                        {(item.keywords || []).join(' / ')}
                                      </CardDescription>
                                    </div>
                                    <Button
                                      size='sm'
                                      variant='outline'
                                      onClick={() => applyPolish(item)}
                                    >
                                      {t('Apply')}
                                    </Button>
                                  </div>
                                </CardHeader>
                                <CardContent className='space-y-3 text-sm'>
                                  <div>
                                    <div className='font-semibold'>
                                      {item.zh?.title || item.zh?.subject}
                                    </div>
                                    <div className='text-muted-foreground'>
                                      {item.zh?.subtitle}
                                    </div>
                                    <div className='mt-2 whitespace-pre-wrap'>
                                      {item.zh?.body}
                                    </div>
                                  </div>
                                  <Separator />
                                  <div>
                                    <div className='font-semibold'>
                                      {item.en?.title || item.en?.subject}
                                    </div>
                                    <div className='text-muted-foreground'>
                                      {item.en?.subtitle}
                                    </div>
                                    <div className='mt-2 whitespace-pre-wrap'>
                                      {item.en?.body}
                                    </div>
                                  </div>
                                </CardContent>
                              </Card>
                            ))}
                          </div>
                        ) : null}
                      </TabsContent>
                    </Tabs>
                  </CardContent>
                </Card>
                <div className='grid min-w-0 gap-4 2xl:grid-cols-2'>
                  <Card>
                    <CardHeader>
                      <CardTitle className='flex items-center gap-2'>
                        <Eye className='text-primary size-5' />
                        {t('Email preview')}
                      </CardTitle>
                      <CardDescription>
                        {t('Current email language')}:{' '}
                        {resolvedLanguage === 'zh'
                          ? t('Chinese copy')
                          : t('English copy')}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className='overflow-hidden rounded-xl border bg-white'>
                        <iframe
                          title='mail-preview'
                          sandbox=''
                          srcDoc={previewHtml}
                          className='h-[420px] w-full bg-white sm:h-[560px]'
                        />
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle className='flex items-center gap-2'>
                        <MessageSquare className='text-primary size-5' />
                        {t('Platform message preview')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className='bg-background h-[420px] overflow-auto rounded-xl border p-3 sm:h-[560px] sm:p-5'>
                        <HtmlContent content={siteMessagePreviewHtml} />
                      </div>
                    </CardContent>
                  </Card>
                </div>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('Recipient preview')}</CardTitle>
                    <CardDescription>
                      {t(
                        'The list is paginated. Recent users include the latest call time.'
                      )}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className='space-y-2 md:hidden'>
                      {targets.map((target) => (
                        <div key={target.id} className='rounded-lg border p-3'>
                          <div className='flex items-center justify-between gap-3'>
                            <span className='font-semibold'>
                              {target.username || target.display_name || '-'}
                            </span>
                            <span className='text-muted-foreground text-xs'>
                              #{target.id}
                            </span>
                          </div>
                          <div className='text-muted-foreground mt-2 grid gap-1 text-xs'>
                            <div className='break-all'>
                              {target.email || '-'}
                            </div>
                            <div>
                              {t('Display name')}: {target.display_name || '-'}
                            </div>
                            <div>
                              {t('Last active')}:{' '}
                              {formatTime(target.last_consume_at)}
                            </div>
                          </div>
                        </div>
                      ))}
                      {targets.length === 0 ? (
                        <div className='text-muted-foreground py-8 text-center'>
                          {emptyRecipientsMessage}
                        </div>
                      ) : null}
                    </div>
                    <div className='hidden overflow-x-auto md:block'>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>ID</TableHead>
                            <TableHead>{t('Username')}</TableHead>
                            <TableHead>{t('Display name')}</TableHead>
                            <TableHead>{t('Email')}</TableHead>
                            <TableHead>{t('Last active')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {targets.map((target) => (
                            <TableRow key={target.id}>
                              <TableCell>{target.id}</TableCell>
                              <TableCell>{target.username || '-'}</TableCell>
                              <TableCell>
                                {target.display_name || '-'}
                              </TableCell>
                              <TableCell>{target.email || '-'}</TableCell>
                              <TableCell>
                                {formatTime(target.last_consume_at)}
                              </TableCell>
                            </TableRow>
                          ))}
                          {targets.length === 0 ? (
                            <TableRow>
                              <TableCell
                                colSpan={5}
                                className='text-muted-foreground py-8 text-center'
                              >
                                {emptyRecipientsMessage}
                              </TableCell>
                            </TableRow>
                          ) : null}
                        </TableBody>
                      </Table>
                    </div>
                    <div className='text-muted-foreground mt-3 flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between'>
                      <div className='flex items-center gap-2'>
                        <span>
                          {t('Page {{current}} of {{total}}', {
                            current: page,
                            total: totalPages,
                          })}
                        </span>
                        <Select
                          value={String(pageSize)}
                          onValueChange={(value) => {
                            setPageSize(Number(value))
                            setPage(1)
                          }}
                        >
                          <SelectTrigger className='h-8 w-24'>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectItem value='10'>10 / {t('page')}</SelectItem>
                            <SelectItem value='20'>20 / {t('page')}</SelectItem>
                            <SelectItem value='50'>50 / {t('page')}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className='flex gap-2'>
                        <Button
                          variant='outline'
                          size='sm'
                          disabled={page <= 1}
                          onClick={() =>
                            setPage((value) => Math.max(1, value - 1))
                          }
                        >
                          {t('Previous')}
                        </Button>
                        <Button
                          variant='outline'
                          size='sm'
                          disabled={page >= totalPages}
                          onClick={() =>
                            setPage((value) => Math.min(totalPages, value + 1))
                          }
                        >
                          {t('Next')}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          <TabsContent value='configuration' className='space-y-4'>
            <div className='grid gap-4 xl:grid-cols-[420px_1fr]'>
              <div className='space-y-4'>
                <Card>
                  <CardHeader>
                    <CardTitle className='flex items-center gap-2'>
                      <Settings className='text-primary size-5' />
                      {t('Model configuration')}
                    </CardTitle>
                    <CardDescription>
                      {t(
                        'Saved token and model are used by the Polish button on the publish page.'
                      )}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className='space-y-3'>
                    <div className='space-y-2'>
                      <Label>{t('Token')}</Label>
                      <Select
                        value={polishToken}
                        onValueChange={(value) => {
                          if (!value || value === polishToken) return
                          polishOptionsRequest.current += 1
                          setModels([])
                          setPolishModel('')
                          setPolishToken(value)
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={t('Select token')} />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          {tokens.map((token) => (
                            <SelectItem key={token.id} value={String(token.id)}>
                              {token.name || `#${token.id}`} ·{' '}
                              {t('Token group')}:{' '}
                              {token.group || t('User group')}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Model')}</Label>
                      <Select
                        value={polishModel}
                        onValueChange={(value) =>
                          value && setPolishModel(value)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={t('Select model')} />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          {models.map((model) => (
                            <SelectItem key={model} value={model}>
                              {model}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className='flex flex-wrap gap-2'>
                      <Button variant='outline' onClick={loadPolishOptions}>
                        <RefreshCw className='size-4' />
                        {t('Refresh tokens and models')}
                      </Button>
                      <Button
                        onClick={handleSavePolishConfig}
                      >
                        <Save className='size-4' />
                        {t('Save configuration')}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className='flex items-center gap-2'>
                      <LayoutTemplate className='text-primary size-5' />
                      {t('Built-in templates')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className='grid gap-3'>
                    {builtInTemplates.map((item) => (
                      <button
                        key={item.id}
                        type='button'
                        className='hover:bg-muted rounded-xl border p-3 text-left transition'
                        onClick={() => handleTemplateSelect(item.id)}
                      >
                        <div className='font-semibold'>{item.name}</div>
                        <div className='text-muted-foreground text-sm'>
                          {item.tone}
                        </div>
                      </button>
                    ))}
                  </CardContent>
                </Card>
              </div>
              <div className='space-y-4'>
                <Card>
                  <CardHeader>
                    <div className='flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between'>
                      <div>
                        <CardTitle className='flex items-center gap-2'>
                          <FileCode2 className='text-primary size-5' />
                          {t('Template configuration')}
                        </CardTitle>
                        <CardDescription>
                          {t(
                            'Edit the HTML template, save it, and the publish page will use it for email delivery.'
                          )}
                        </CardDescription>
                      </div>
                      <Select
                        value={selectedTemplateId}
                        onValueChange={(value) =>
                          value && handleTemplateSelect(value)
                        }
                      >
                        <SelectTrigger className='w-full lg:w-64'>
                          <SelectValue placeholder={t('Apply template')} />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          {templateOptions.map((item) => (
                            <SelectItem key={item.key} value={item.key}>
                              {item.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </CardHeader>
                  <CardContent className='space-y-3'>
                    <div className='space-y-2'>
                      <Label>{t('Template name')}</Label>
                      <Input
                        value={templateName}
                        onChange={(event) =>
                          setTemplateName(event.target.value)
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Template HTML code')}</Label>
                      <Textarea
                        className='min-h-[460px] resize-y font-mono text-xs'
                        value={templateHtml}
                        onChange={(event) =>
                          setTemplateHtml(event.target.value)
                        }
                      />
                    </div>
                    <div className='flex flex-wrap gap-2'>
                      <Button onClick={handleSaveTemplate}>
                        <Save className='size-4' />
                        {t('Save current template')}
                      </Button>
                      <Button
                        variant='outline'
                        onClick={() => toast.success(t('Template applied'))}
                      >
                        <LayoutTemplate className='size-4' />
                        {t('Use this template')}
                      </Button>
                      <Button
                        tone='warning'
                        variant='outline'
                        onClick={handleResetTemplate}
                      >
                        <RotateCcw className='size-4' />
                        {t('Reset built-in template')}
                      </Button>
                    </div>
                    <div className='bg-muted/40 text-muted-foreground rounded-lg border p-3 text-xs leading-6'>
                      <div className='text-foreground font-semibold'>
                        {t('Template placeholders')}
                      </div>
                      <div>
                        {t(
                          'Use placeholders like {{name}} or {{site_url}} inside the HTML template.'
                        )}
                      </div>
                      <div>
                        {t('When button URL is empty, the button is hidden.')}
                      </div>
                      <div className='mt-2 flex flex-wrap gap-2'>
                        {[
                          '{{name}}',
                          '{{site_name}}',
                          '{{site_url}}',
                          '{{logo_url}}',
                          '{{title}}',
                          '{{subtitle}}',
                          '{{body}}',
                          '{{button_text}}',
                          '{{button_html}}',
                        ].map((item) => (
                          <Badge key={item} variant='outline'>
                            {item}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('Template preview')}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className='overflow-hidden rounded-xl border bg-white'>
                      <iframe
                        title='template-preview'
                        sandbox=''
                        srcDoc={previewHtml}
                        className='h-[480px] w-full bg-white sm:h-[720px]'
                      />
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
