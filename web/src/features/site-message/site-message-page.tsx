import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import DOMPurify from 'dompurify'
import {
  ArrowLeft,
  ChevronRight,
  History,
  Inbox,
  Loader2,
  MailCheck,
  Pencil,
  Save,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import {
  adminUpdateSiteMessage,
  getSiteMessage,
  getSiteMessages,
  markAllSiteMessagesRead,
  markSiteMessageRead,
} from './api'
import type { SiteMessage, SiteMessageDraft } from './types'

const PAGE_SIZE = 10

function isChineseLanguage(lang?: string) {
  return String(lang || '')
    .toLowerCase()
    .startsWith('zh')
}

function fieldText(
  message: SiteMessage | null | undefined,
  lang: string | undefined,
  key: 'title' | 'content'
) {
  if (!message) return ''
  const primary = isChineseLanguage(lang) ? `${key}_zh` : `${key}_en`
  const fallback = isChineseLanguage(lang) ? `${key}_en` : `${key}_zh`
  return (
    (message[primary as keyof SiteMessage] as string | undefined) ||
    (message[fallback as keyof SiteMessage] as string | undefined) ||
    ''
  )
}

function formatShanghaiTime(value?: number) {
  const timestamp = Number(value || 0)
  if (!timestamp) return '-'
  const date = new Date(timestamp * 1000)
  if (Number.isNaN(date.getTime())) return '-'
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((acc, part) => {
      acc[part.type] = part.value
      return acc
    }, {})
  return `GMT+8 ${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}

function stripInlinePublishTime(html: string) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .split('\n')
    .filter((line) => {
      const text = line
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .trim()
      if (!text) return false
      if (/GMT\+8/i.test(text) && /\d{1,2}:\d{2}:\d{2}/.test(text)) {
        return false
      }
      if (/Published\s+at\s*:/i.test(text)) return false
      if (/发布时间\s*[:：]/.test(text)) return false
      return true
    })
    .join('\n')
}

function stripSeparatorBlocks(html: string) {
  return String(html || '')
    .replace(
      /<div\b[^>]*(?:height\s*:\s*1px|border-top\s*:\s*1px|background\s*:\s*#e5e7eb|max-width\s*:\s*88%)[^>]*>\s*<\/div>/gi,
      ''
    )
    .replace(/<hr\b[^>]*>/gi, '')
}

function cleanContent(html: string) {
  return stripSeparatorBlocks(stripInlinePublishTime(html))
    .replace(/^\s*<article\b[^>]*>\s*/i, '')
    .replace(/\s*<\/article>\s*$/i, '')
    .replace(
      /^\s*(?:<div[^>]*>\s*)?<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>\s*(?:<\/div>)?/i,
      ''
    )
    .replace(/text-align\s*:\s*center;?/gi, '')
}

function plainText(html: string) {
  return cleanContent(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .trim()
}

function htmlFromText(text: string) {
  return String(text || '').replaceAll('\n', '<br>')
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function stripLeadingTitleBlock(html: string, title: string) {
  const source = String(html || '')
  const normalizedTitle = String(title || '').trim()
  if (!normalizedTitle) return source
  const escapedTitle = escapeRegExp(normalizedTitle)
  const patterns = [
    new RegExp(
      `^\\s*(?:<article[^>]*>\\s*)?(?:<div[^>]*>\\s*)?<h[1-6][^>]*>\\s*${escapedTitle}\\s*<\\/h[1-6]>\\s*(?:<\\/div>)?\\s*`,
      'i'
    ),
    new RegExp(
      `^\\s*(?:<article[^>]*>\\s*)?(?:<div[^>]*>\\s*)?<p[^>]*>\\s*${escapedTitle}\\s*<\\/p>\\s*(?:<\\/div>)?\\s*`,
      'i'
    ),
  ]
  let output = source
  for (const pattern of patterns) {
    if (pattern.test(output)) {
      output = output.replace(pattern, '')
      break
    }
  }
  return output
}

function normalizeTitleText(value: string) {
  return String(value || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\p{P}\p{S}]+$/u, '')
    .toLocaleLowerCase()
}

function stripRepeatedTitleLine(html: string, title: string) {
  const normalizedTitle = normalizeTitleText(title)
  if (!normalizedTitle) return html

  const lines = plainText(html)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (!lines.length || normalizeTitleText(lines[0]) !== normalizedTitle) {
    return html
  }

  const firstLine = lines[0]
  const escaped = escapeRegExp(firstLine)
  const htmlText = String(html)
  const prefixPatterns = [
    new RegExp(
      `^\\s*(?:<article[^>]*>\\s*)?(?:<div[^>]*>\\s*)?<p[^>]*>\\s*${escaped}\\s*<\\/p>\\s*(?:<\\/div>)?`,
      'i'
    ),
    new RegExp(
      `^\\s*(?:<article[^>]*>\\s*)?(?:<div[^>]*>\\s*)?<h[1-6][^>]*>\\s*${escaped}\\s*<\\/h[1-6]>\\s*(?:<\\/div>)?`,
      'i'
    ),
  ]
  let result = htmlText
  for (const pattern of prefixPatterns) {
    result = result.replace(pattern, '')
  }
  return result
}

function historyList(value?: string) {
  try {
    const parsed = JSON.parse(value || '[]')
    return Array.isArray(parsed) ? parsed.filter(Boolean).map(Number) : []
  } catch {
    return []
  }
}

function displayParts(html: string, title = '') {
  const source = stripRepeatedTitleLine(
    stripLeadingTitleBlock(cleanContent(html), title),
    title
  )
  const paragraph = source.match(/<p[^>]*>([\s\S]*?)<\/p>/i)
  if (paragraph) {
    return {
      subtitle: plainText(paragraph[1]),
      body: stripSeparatorBlocks(source.replace(paragraph[0], '')),
    }
  }
  const lines = plainText(source)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length > 1 && lines[0].length <= 120) {
    return {
      subtitle: lines[0],
      body: htmlFromText(lines.slice(1).join('\n')),
    }
  }
  return { subtitle: '', body: stripSeparatorBlocks(source) }
}

function draftFromMessage(message: SiteMessage): SiteMessageDraft {
  return {
    title_zh: message.title_zh || '',
    content_zh: plainText(message.content_zh || ''),
    title_en: message.title_en || '',
    content_en: plainText(message.content_en || ''),
  }
}

function interpolateDisplayName(content: string, displayName: string) {
  if (!displayName) return content
  return content
    .replaceAll('{{name}}', displayName)
    .replaceAll('{{username}}', displayName)
    .replaceAll('示例用户', displayName)
    .replaceAll('Example User', displayName)
}

function useInvalidateSiteMessageQueries() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['site-message'] })
  }
}

export function SiteMessageListPage() {
  const { t, i18n } = useTranslation()
  const [page, setPage] = useState(1)
  const invalidateSiteMessages = useInvalidateSiteMessageQueries()

  const listQuery = useQuery({
    queryKey: ['site-message', 'list', page, PAGE_SIZE],
    queryFn: () => getSiteMessages(page, PAGE_SIZE),
  })

  const data = listQuery.data?.data
  const items = Array.isArray(data?.items) ? data.items : []
  const total = Number(data?.total || 0)
  const unread = Number(data?.unread || 0)
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const language = i18n.resolvedLanguage || i18n.language

  const readAllMutation = useMutation({
    mutationFn: markAllSiteMessagesRead,
    onSuccess: (res) => {
      if (!res.success) {
        toast.error(res.message || t('Failed to mark all messages as read'))
        return
      }
      toast.success(t('All platform messages have been marked as read'))
      invalidateSiteMessages()
    },
  })

  const handleReadAll = () => {
    if (unread <= 0) {
      toast.info(t('There are no unread platform messages.'))
      return
    }
    readAllMutation.mutate()
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {t('Platform Messages')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t('View platform notices and account messages in one place.')}
      </SectionPageLayout.Description>
      <SectionPageLayout.Actions>
        <Badge variant={unread > 0 ? 'destructive' : 'secondary'}>
          {t('{{count}} unread', { count: unread })}
        </Badge>
        <Button
          variant='outline'
          onClick={handleReadAll}
          disabled={readAllMutation.isPending}
        >
          <MailCheck className='size-4' />
          {t('Mark all as read')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <Card className='min-h-[520px]'>
          <CardHeader className='border-b'>
            <CardTitle className='flex items-center gap-2'>
              <Inbox className='text-primary size-5' />
              {t('Message list')}
            </CardTitle>
          </CardHeader>
          <CardContent className='p-0'>
            {listQuery.isLoading ? (
              <div className='text-muted-foreground flex min-h-[360px] items-center justify-center'>
                <Loader2 className='mr-2 size-5 animate-spin' />
                {t('Loading...')}
              </div>
            ) : items.length === 0 ? (
              <div className='text-muted-foreground flex min-h-[360px] flex-col items-center justify-center gap-2 text-center'>
                <Inbox className='size-10' />
                <div className='font-semibold'>{t('No platform messages')}</div>
              </div>
            ) : (
              <div className='divide-y'>
                {items.map((message) => {
                  const publicId = String(message.public_id || message.id)
                  return (
                    <Link
                      key={message.id}
                      to='/console/site_message/$id'
                      params={{ id: publicId }}
                      className='hover:bg-muted/50 grid gap-3 p-4 text-left transition sm:grid-cols-[1fr_auto] sm:items-center'
                    >
                      <div className='min-w-0'>
                        <div className='flex min-w-0 items-center gap-2'>
                          {!message.is_read && (
                            <span className='size-2.5 shrink-0 rounded-full bg-rose-500' />
                          )}
                          <strong className='truncate text-sm sm:text-base'>
                            {fieldText(message, language, 'title') ||
                              t('Untitled message')}
                          </strong>
                          <Badge
                            variant={
                              message.is_read ? 'outline' : 'destructive'
                            }
                            className='shrink-0'
                          >
                            {message.is_read ? t('Read') : t('Unread')}
                          </Badge>
                        </div>
                        <div className='text-muted-foreground mt-1 text-xs'>
                          {formatShanghaiTime(message.created_at)}
                        </div>
                      </div>
                      <div className='text-muted-foreground flex items-center justify-end'>
                        <ChevronRight className='size-5' />
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
            <div className='text-muted-foreground flex flex-col gap-3 border-t p-4 text-sm sm:flex-row sm:items-center sm:justify-between'>
              <span>
                {t('Page {{current}} of {{total}}', {
                  current: page,
                  total: totalPages,
                })}
              </span>
              <div className='flex gap-2'>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  {t('Previous')}
                </Button>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                >
                  {t('Next')}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

export function SiteMessageDetailPage({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const invalidateSiteMessages = useInvalidateSiteMessageQueries()
  const currentUser = useAuthStore((state) => state.auth.user)
  const isAdmin = (currentUser?.role ?? 0) >= ROLE.ADMIN
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<SiteMessageDraft>({
    title_zh: '',
    content_zh: '',
    title_en: '',
    content_en: '',
  })

  const messageQuery = useQuery({
    queryKey: ['site-message', 'detail', id],
    queryFn: () => getSiteMessage(id),
  })

  const message = messageQuery.data?.data ?? null
  const language = i18n.resolvedLanguage || i18n.language
  const displayName =
    currentUser?.display_name ||
    currentUser?.username ||
    String(currentUser?.id || '')

  useEffect(() => {
    if (message) {
      setDraft(draftFromMessage(message))
    }
  }, [message?.id])

  const readMutation = useMutation({
    mutationFn: markSiteMessageRead,
    onSuccess: () => {
      invalidateSiteMessages()
    },
  })

  useEffect(() => {
    if (message && !message.is_read && !readMutation.isPending) {
      readMutation.mutate(String(message.public_id || message.id))
    }
  }, [message?.id, message?.is_read])

  const saveMutation = useMutation({
    mutationFn: () =>
      adminUpdateSiteMessage(String(message?.public_id || message?.id || id), {
        title_zh: draft.title_zh.trim(),
        content_zh: htmlFromText(draft.content_zh.trim()),
        title_en: draft.title_en.trim(),
        content_en: htmlFromText(draft.content_en.trim()),
      }),
    onSuccess: (res) => {
      if (!res.success) {
        toast.error(res.message || t('Failed to save platform message'))
        return
      }
      toast.success(t('Platform message saved'))
      setEditing(false)
      invalidateSiteMessages()
    },
  })

  const updateHistory = useMemo(
    () => historyList(message?.update_history),
    [message?.update_history]
  )
  const hasAdminUpdate =
    updateHistory.length > 0 && Number(message?.updated_at || 0) > 0
  const rawContent = interpolateDisplayName(
    fieldText(message, language, 'content'),
    displayName
  )
  const parts = displayParts(rawContent, fieldText(message, language, 'title'))
  const sanitizedBody = DOMPurify.sanitize(parts.body || '')

  const resetDraft = () => {
    if (message) {
      setDraft(draftFromMessage(message))
    }
    setEditing(false)
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Actions>
        <Button variant='outline' render={<Link to='/console/site_message' />}>
          <ArrowLeft className='size-4' />
          {t('Back to list')}
        </Button>
        {isAdmin && message ? (
          editing ? (
            <>
              <Button
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending}
              >
                <Save className='size-4' />
                {t('Save')}
              </Button>
              <Button variant='outline' onClick={resetDraft}>
                <X className='size-4' />
                {t('Cancel')}
              </Button>
            </>
          ) : (
            <Button onClick={() => setEditing(true)}>
              <Pencil className='size-4' />
              {t('Edit')}
            </Button>
          )
        ) : null}
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <Card className='min-h-[calc(100dvh-150px)]'>
          <CardContent className='p-0'>
            {messageQuery.isLoading ? (
              <div className='text-muted-foreground flex min-h-[520px] items-center justify-center'>
                <Loader2 className='mr-2 size-5 animate-spin' />
                {t('Loading...')}
              </div>
            ) : !message ? (
              <div className='text-muted-foreground flex min-h-[520px] flex-col items-center justify-center gap-2'>
                <Inbox className='size-10' />
                <div className='font-semibold'>{t('Message not found')}</div>
              </div>
            ) : editing ? (
              <div className='mx-auto max-w-5xl space-y-8 p-4 sm:p-8'>
                <div className='grid gap-4 lg:grid-cols-2'>
                  <div className='bg-background/70 space-y-4 rounded-2xl border p-4'>
                    <div className='text-base font-bold'>
                      {t('Chinese content')}
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Title')}</Label>
                      <Input
                        value={draft.title_zh}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            title_zh: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Content')}</Label>
                      <Textarea
                        value={draft.content_zh}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            content_zh: event.target.value,
                          }))
                        }
                        className='h-72 max-h-72 min-h-72 resize-none'
                      />
                    </div>
                  </div>
                  <div className='bg-background/70 space-y-4 rounded-2xl border p-4'>
                    <div className='text-base font-bold'>
                      {t('English content')}
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Title')}</Label>
                      <Input
                        value={draft.title_en}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            title_en: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Content')}</Label>
                      <Textarea
                        value={draft.content_en}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            content_en: event.target.value,
                          }))
                        }
                        className='h-72 max-h-72 min-h-72 resize-none'
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <article className='mx-auto flex w-full max-w-6xl flex-col px-4 py-6 sm:px-8 sm:py-8'>
                <header className='text-center'>
                  <h1 className='text-foreground text-2xl font-black tracking-tight sm:text-4xl'>
                    {fieldText(message, language, 'title') ||
                      t('Untitled message')}
                  </h1>
                  {parts.subtitle ? (
                    <p className='text-muted-foreground mx-auto mt-4 max-w-3xl text-sm leading-7 sm:text-base'>
                      {parts.subtitle}
                    </p>
                  ) : null}
                  <div className='bg-border mx-auto mt-5 h-px w-[88%] max-w-4xl' />
                </header>

                <section className='text-foreground/90 [&_a]:text-primary mx-auto mt-6 w-full max-w-4xl text-left text-sm leading-8 sm:text-base [&_a]:underline [&_strong]:font-black'>
                  <div dangerouslySetInnerHTML={{ __html: sanitizedBody }} />
                </section>

                <footer className='text-muted-foreground mx-auto mt-8 w-full max-w-4xl text-xs leading-7'>
                  <div className='ml-auto grid w-fit grid-cols-[5.5rem_auto_1.5rem] items-center gap-x-2 gap-y-1'>
                    <span className='text-right'>{t('Published at')}:</span>
                    <span>{formatShanghaiTime(message.created_at)}</span>
                    <span />
                    {hasAdminUpdate ? (
                      <>
                        <span className='text-right'>{t('Updated at')}:</span>
                        <span>{formatShanghaiTime(message.updated_at)}</span>
                        <Popover>
                          <PopoverTrigger
                            className='bg-primary text-primary-foreground inline-flex size-5 items-center justify-center rounded-full'
                            aria-label={t('Update history')}
                          >
                            <History className='size-3.5' />
                          </PopoverTrigger>
                          <PopoverContent
                            align='end'
                            side='top'
                            className='w-80 p-4 text-xs leading-6'
                          >
                            <div className='mb-2 font-bold'>
                              {t('Update history')}
                            </div>
                            <div className='space-y-1'>
                              {updateHistory.map((item, index) => (
                                <div key={`${item}-${index}`}>
                                  {index === 0
                                    ? t('First update')
                                    : index === updateHistory.length - 1
                                      ? t('Last update')
                                      : t('Update {{index}}', {
                                          index: index + 1,
                                        })}
                                  : {formatShanghaiTime(item)}
                                </div>
                              ))}
                            </div>
                            <div className='text-muted-foreground mt-3 border-t pt-3'>
                              {t('The latest correction date prevails.')}
                            </div>
                          </PopoverContent>
                        </Popover>
                      </>
                    ) : null}
                  </div>
                </footer>
              </article>
            )}
          </CardContent>
        </Card>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
