/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Flag,
  Layers,
  MessageSquare,
  MessagesSquare,
  PanelRight,
  Send,
  Tag,
  Wallet,
  XCircle,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { InboxNotice } from '@/components/console/inbox'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { useMediaQuery } from '@/hooks/use-media-query'
import { api } from '@/lib/api'
import { formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import {
  categoryLabel,
  formatTime,
  getRef,
  notifyTicketUnreadChanged,
  PRIORITY_META,
  QUICK_REPLIES,
  STATUS_META,
  type TicketDetail,
} from './ticket'
import { ImageUploader, type TicketImageInput } from './ticket-images'
import { TicketMessages } from './ticket-messages'

type Action = 'processing' | 'resolved' | 'closed' | 'reply'
export function TicketThread(props: {
  admin: boolean
  ticketRef: string
  explicit: boolean
  onBack: () => void
}) {
  const { t } = useTranslation()
  const id = useAuthStore((s) => s.auth.user?.id)
  const { admin, ticketRef } = props
  const client = useQueryClient()
  const [content, setContent] = useState('')
  const [images, setImages] = useState<string[]>([])
  const imageInput = useRef<TicketImageInput>(null)
  const [uploading, setUploading] = useState(false)
  const [toggle, setToggle] = useState(false)
  const [quick, setQuick] = useState(false)
  const wide = useMediaQuery('(min-width: 1280px)')
  const base = admin ? '/api/ticket/admin/' : '/api/ticket/self/'
  const key = ['ticket', 'detail', id, admin, ticketRef]
  const detail = useQuery({
    queryKey: key,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const { data } = await api.get(base + encodeURIComponent(ticketRef), {
        signal,
        disableDuplicate: true,
      })
      if (!data.success || !data.data?.ticket) {
        throw new Error(data.message || t('Request failed'))
      }
      return data.data as TicketDetail
    },
    retry: false,
  })
  const data = detail.data
  const ticket = data?.ticket
  const invalidate = () => {
    void client.invalidateQueries({ queryKey: ['ticket', 'list'] })
    notifyTicketUnreadChanged()
  }
  const lastRead = useRef<string | null>(null)
  const { mutate: read } = useMutation({
    mutationFn: async (ref: string) => {
      const result = await api.post(
        `/api/ticket/self/${encodeURIComponent(ref)}/read`,
        {}
      )
      if (!result.data?.success) {
        throw new Error(result.data?.message || t('Request failed'))
      }
    },
    onSuccess: invalidate,
  })
  useEffect(() => {
    if (admin || !props.explicit || !ticket?.user_unread) return
    const ref = getRef(ticket)
    const latest = `${ref}/${data?.messages?.at(-1)?.id ?? ticket.last_reply_at}`
    if (latest === lastRead.current) return
    lastRead.current = latest
    read(ref)
  }, [ticket, data, read, admin, props.explicit])
  const action = useMutation({
    mutationFn: async (next: Action) => {
      const url = base + encodeURIComponent(ticketRef)
      const res =
        next === 'reply'
          ? await api.post(`${url}/reply`, { content: content.trim(), images })
          : await api.put(
              url + (admin ? '/status' : '/close'),
              admin ? { status: next } : {}
            )
      if (!res.data?.success) {
        throw new Error(res.data?.message || t('Request failed'))
      }
      return res.data.data as TicketDetail | undefined
    },
    onSuccess: (result, next) => {
      if (next === 'reply') {
        setContent('')
        setImages([])
        toast.success(t('已回复'))
      } else toast.success(t('状态已更新'))
      if (result?.ticket && Array.isArray(result.messages)) {
        client.setQueryData(key, result)
      } else void detail.refetch()
      invalidate()
    },
  })
  if (!ticket || !data) {
    return (
      <>
        <Button
          variant='ghost'
          className='m-2 w-fit @2xl/inbox:hidden'
          onClick={props.onBack}
        >
          <ArrowLeft />
          {t('Back to list')}
        </Button>
        <InboxNotice
          loading={detail.isLoading}
          error={detail.isError}
          onRetry={() => void detail.refetch()}
        >
          {detail.error?.message || t('请选择工单')}
        </InboxNotice>
      </>
    )
  }
  const status = STATUS_META[ticket.status] || STATUS_META.open
  const priority = PRIORITY_META[ticket.priority] || PRIORITY_META.normal
  const closed = ticket.status === 'closed'
  const lines = [
    { icon: Layers, label: t('User Group'), value: data.user_group || '—' },
    {
      icon: Wallet,
      label: t('Current Balance'),
      value: formatQuota(data.user_quota),
    },
    {
      icon: Tag,
      label: t('Category'),
      value: categoryLabel(ticket.category, t),
    },
    { icon: Flag, label: t('Priority'), value: t(priority.label) },
    {
      icon: MessageSquare,
      label: t('消息数'),
      value: data.messages?.length || 0,
    },
    {
      icon: CalendarDays,
      label: t('Created At'),
      value: formatTime(ticket.created_at).slice(5),
    },
    {
      icon: Clock3,
      label: t('最后回复'),
      value: formatTime(ticket.last_reply_at || ticket.updated_at).slice(5),
    },
  ]
  if (ticket.closed_at) {
    lines.push({
      icon: XCircle,
      label: t('关闭时间'),
      value: formatTime(ticket.closed_at).slice(5),
    })
  }
  const info = (
    <div className='space-y-4 text-[13px]'>
      <div className='flex min-w-0 items-center gap-2.5 border-b pb-4'>
        <span className='text-info bg-info/10 grid size-10 shrink-0 place-items-center rounded-full font-semibold'>
          {ticket.username?.slice(0, 2).toUpperCase()}
        </span>
        <div className='min-w-0'>
          {admin ? (
            <Link
              to='/users'
              target='_blank'
              rel='noopener noreferrer'
              search={{ filter: String(ticket.user_id) }}
              className='text-primary flex items-center gap-1 font-semibold hover:underline'
            >
              <span className='truncate'>{ticket.username}</span>
              <ArrowUpRight className='size-3.5 shrink-0' />
            </Link>
          ) : (
            <strong className='block truncate'>{ticket.username}</strong>
          )}
          <div className='text-muted-foreground mt-1 text-xs'>
            UID {ticket.user_id}
          </div>
        </div>
      </div>
      <dl className='space-y-3'>
        {lines.map(({ icon: Icon, label, value }, i) => (
          <div
            className={cn(
              'flex items-center justify-between gap-2',
              i === 2 && 'mt-4 border-t pt-4'
            )}
            key={label}
          >
            <dt className='text-muted-foreground flex shrink-0 items-center gap-2'>
              <Icon className='size-3.5' />
              {label}
            </dt>
            <dd className='text-end font-medium [overflow-wrap:anywhere] tabular-nums'>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {!closed && (
        <div className='grid gap-2 border-t pt-4'>
          {admin && ticket.status !== 'processing' && (
            <Button
              variant='outline'
              disabled={action.isPending}
              onClick={() => action.mutate('processing')}
            >
              <Clock3 />
              {t('标记处理中')}
            </Button>
          )}
          {admin && ticket.status !== 'resolved' && (
            <Button
              variant='outline'
              className='bg-success/5 text-success border-success/20 hover:bg-success/10 hover:text-success'
              disabled={action.isPending}
              onClick={() => action.mutate('resolved')}
            >
              <CheckCircle2 />
              {t('处理完成')}
            </Button>
          )}
          <Button
            tone='warning'
            variant='outline'
            disabled={action.isPending}
            onClick={() => action.mutate('closed')}
          >
            <XCircle />
            {t('关闭工单')}
          </Button>
          <p className='text-muted-foreground text-xs leading-5'>
            {t('关闭后系统会自动追加结束提示，10 天后自动清理。')}
          </p>
        </div>
      )}
    </div>
  )
  const sendDisabled = !content.trim() || action.isPending || uploading
  return (
    <div className='flex min-h-0 flex-1'>
      <section className='flex min-h-0 min-w-0 flex-1 flex-col'>
        <header className='flex shrink-0 items-center gap-2 border-b px-3 py-3 sm:px-5 sm:py-4'>
          <Button
            variant='ghost'
            className='@2xl/inbox:hidden'
            size='icon-sm'
            aria-label={t('Back to list')}
            onClick={props.onBack}
          >
            <ArrowLeft />
          </Button>
          <div className='min-w-0 flex-1'>
            <h2
              className='line-clamp-2 text-[15px] leading-6 font-semibold tracking-tight [overflow-wrap:anywhere]'
              title={ticket.title}
            >
              {ticket.title}
            </h2>
            <div className='text-muted-foreground mt-1 flex items-center gap-1 text-xs'>
              #{getRef(ticket)}
              <CopyButton
                value={getRef(ticket)}
                size='sm'
                aria-label={t('Copy')}
              />
              <span className='ms-1 truncate border-s ps-2'>
                {categoryLabel(ticket.category, t)}
              </span>
            </div>
          </div>
          <span
            className={cn(
              'max-w-[30%] truncate rounded-md px-2 py-1 text-xs font-medium',
              status.cls
            )}
          >
            {t(status.label)}
          </span>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('工单资料')}
            aria-expanded={wide ? !toggle : toggle}
            onClick={() => setToggle(!toggle)}
          >
            <PanelRight />
          </Button>
        </header>
        <TicketMessages messages={data.messages || []} admin={admin} />
        {action.isError && (
          <p role='alert' className='text-destructive px-5 text-sm'>
            {action.error.message}
          </p>
        )}
        {closed ? (
          <p className='text-muted-foreground border-t p-4 text-center text-sm'>
            {t('该工单已关闭')}
          </p>
        ) : (
          <div className='focus-within:border-primary/60 bg-card mx-3 mb-3 max-h-[48%] shrink-0 overflow-auto rounded-lg border p-2.5 sm:mx-5 sm:mb-5 sm:px-3'>
            <Textarea
              onPaste={(event) => imageInput.current?.paste(event)}
              rows={2}
              aria-label={t('回复工单')}
              placeholder={t('Type a reply…')}
              value={content}
              className='h-20 min-h-12 resize-none border-none px-1 py-1 text-sm shadow-none focus-visible:shadow-none! focus-visible:ring-0'
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={(e) => {
                if (
                  !e.nativeEvent.isComposing &&
                  e.key === 'Enter' &&
                  (e.ctrlKey || e.metaKey) &&
                  !sendDisabled
                ) {
                  e.preventDefault()
                  action.mutate('reply')
                }
              }}
            />
            <div className='text-muted-foreground flex flex-wrap items-center gap-1 border-t pt-2'>
              <ImageUploader
                ref={imageInput}
                compact
                value={images}
                onChange={setImages}
                disabled={action.isPending}
                onUploadingChange={setUploading}
              />
              {admin && (
                <Popover open={quick} onOpenChange={setQuick}>
                  <PopoverTrigger render={<Button variant='ghost' size='sm' />}>
                    <MessagesSquare aria-hidden />
                    {t('常用回复')}
                  </PopoverTrigger>
                  <PopoverContent className='max-h-72 w-80 max-w-[90vw] gap-1 overflow-auto p-1'>
                    {QUICK_REPLIES.map((line) => (
                      <button
                        type='button'
                        key={line}
                        onClick={() => {
                          setContent(
                            [content.trim(), t(line)].filter(Boolean).join('\n')
                          )
                          setQuick(false)
                        }}
                        className='hover:bg-muted rounded p-2 text-start text-xs leading-5'
                      >
                        {t(line)}
                      </button>
                    ))}
                  </PopoverContent>
                </Popover>
              )}
              <span className='ms-auto self-center text-[11px] max-lg:hidden'>
                Ctrl + Enter
              </span>
              <Button
                size='sm'
                className='ms-auto lg:ms-2'
                disabled={sendDisabled}
                onClick={() => action.mutate('reply')}
              >
                <Send />
                {t('Send')}
              </Button>
            </div>
          </div>
        )}
      </section>
      {wide && !toggle && (
        <aside className='w-[clamp(14rem,19vw,17rem)] shrink-0 overflow-auto border-s px-5 py-5'>
          <h3 className='mb-5 text-sm font-semibold'>{t('工单资料')}</h3>
          {info}
        </aside>
      )}
      {!wide && (
        <Dialog open={toggle} onOpenChange={setToggle}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('工单资料')}</DialogTitle>
            </DialogHeader>
            {info}
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
