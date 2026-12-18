/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  History,
  MailOpen,
  Pencil,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { InboxNotice } from '@/components/console/inbox'
import { MessageArticle } from '@/components/console/message-layout'
import { HtmlContent } from '@/components/html-content'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import {
  adminUpdateSiteMessage,
  getSiteMessage,
  markSiteMessageRead,
} from './api'
import { MessageCategorySelect } from './category-select'
import { MessageCategoryIcon } from './message-category'
import {
  displayParts,
  draftFromMessage,
  fieldText,
  formatShanghaiTime,
  historyList,
  htmlFromText,
  interpolateDisplayName,
  messageSenderKey,
  signInNotice,
  subscriptionNotice,
  messageCategory,
  messageRef,
} from './message-content'
import type { SiteMessage, SiteMessageDraft } from './types'

function AccountMessageLink({ message }: { message: SiteMessage }) {
  const { t } = useTranslation()
  const walletVisible = useIsSidebarModuleVisible('/wallet')
  const securityVisible = useIsSidebarModuleVisible('/security')
  const membershipVisible = useIsSidebarModuleVisible('/console/member_upgrade')
  const { source } = message
  // Old, unmatched receipts lack a catalog. Keep both permitted destinations.
  const legacy =
    source === 'subscription.purchase' &&
    message.title_en === 'Subscription purchased'
  return (
    <div className='mt-5 flex flex-wrap gap-2 empty:hidden'>
      {source === 'account.login' && securityVisible && (
        <Button
          variant='outline'
          render={<Link to='/profile' search={{ tab: 'security' }} />}
        >
          {t('Account security')}
          <ArrowRight className='text-primary' aria-hidden />
        </Button>
      )}
      {(source === 'membership.purchase' || legacy) && membershipVisible && (
        <Button
          variant='outline'
          render={<Link to='/console/member_upgrade' />}
        >
          {t('View PRO membership')}
          <ArrowRight className='text-primary' aria-hidden />
        </Button>
      )}
      {source === 'subscription.purchase' && walletVisible && (
        <Button
          variant='outline'
          render={<Link to='/wallet' hash='subscription' />}
        >
          {t('My Subscriptions')}
          <ArrowRight className='text-primary' aria-hidden />
        </Button>
      )}
      {(source === 'wallet.topup' || source === 'wallet.refund') &&
        walletVisible && (
          <Button
            variant='outline'
            render={<Link to='/wallet' hash='billing' />}
          >
            {t('View bills')}
            <ArrowRight className='text-primary' aria-hidden />
          </Button>
        )}
      {source === 'wallet.redeem' && walletVisible && (
        <Button variant='outline' render={<Link to='/wallet' />}>
          {t('Wallet')}
          <ArrowRight className='text-primary' aria-hidden />
        </Button>
      )}
    </div>
  )
}

function MessageEditor({
  message,
  close,
}: {
  message: SiteMessage
  close: () => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [draft, setDraft] = useState<SiteMessageDraft>(() =>
    draftFromMessage(message)
  )
  const save = useMutation({
    mutationFn: async () => {
      const res = await adminUpdateSiteMessage(messageRef(message), {
        category: draft.category,
        title_zh: draft.title_zh.trim(),
        content_zh: htmlFromText(draft.content_zh.trim()),
        title_en: draft.title_en.trim(),
        content_en: htmlFromText(draft.content_en.trim()),
      })
      if (!res.success) {
        throw new Error(res.message || t('Failed to save platform message'))
      }
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['site-message'] })
      toast.success(t('Platform message saved'))
      close()
    },
  })
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) close()
      }}
    >
      <DialogContent className='sm:max-w-3xl'>
        <DialogHeader>
          <DialogTitle>
            {t('Edit')} · {t('Message inbox')}
          </DialogTitle>
        </DialogHeader>
        <MessageCategorySelect
          value={draft.category || 'announcement'}
          onChange={(category) => setDraft({ ...draft, category })}
        />
        <div className='grid gap-4 sm:grid-cols-2'>
          {(['zh', 'en'] as const).map((locale) => (
            <fieldset key={locale} className='grid min-w-0 gap-2'>
              <legend className='mb-2 font-semibold'>
                {locale === 'zh' ? t('Chinese content') : t('English content')}
              </legend>
              <Label htmlFor={`title-${locale}`}>{t('Title')}</Label>
              <Input
                id={`title-${locale}`}
                value={draft[`title_${locale}`]}
                onChange={(e) =>
                  setDraft({ ...draft, [`title_${locale}`]: e.target.value })
                }
              />
              <Label htmlFor={`content-${locale}`}>{t('Content')}</Label>
              <Textarea
                className='h-48 resize-y sm:h-72'
                id={`content-${locale}`}
                value={draft[`content_${locale}`]}
                onChange={(e) =>
                  setDraft({ ...draft, [`content_${locale}`]: e.target.value })
                }
              />
            </fieldset>
          ))}
        </div>
        {save.isError && (
          <p role='alert' className='text-destructive'>
            {save.error.message}
          </p>
        )}
        <DialogFooter>
          <Button variant='outline' disabled={save.isPending} onClick={close}>
            {t('Cancel')}
          </Button>
          <Button
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {t('Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function MessageReader(props: {
  id: string
  explicit: boolean
  onBack: () => void
  previous?: () => void
  next?: () => void
}) {
  const { t, i18n } = useTranslation()
  const client = useQueryClient()
  const user = useAuthStore((state) => state.auth.user)
  const [editing, setEditing] = useState(false)
  const language = i18n.resolvedLanguage || i18n.language
  const {
    data: message,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['site-message', 'detail', user?.id, props.id],
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await getSiteMessage(props.id)
      if (!res.success || !res.data) {
        throw new Error(res.message || t('Message not found'))
      }
      return res.data
    },
    retry: false,
  })
  const { mutate: markRead, isPending: reading } = useMutation({
    mutationFn: async (id: string) => {
      const res = await markSiteMessageRead(id)
      if (!res.success) throw new Error(res.message || t('Request failed'))
    },
    onSuccess: () =>
      void client.invalidateQueries({ queryKey: ['site-message'] }),
  })
  const opened = useRef(false)
  useEffect(() => {
    if (!props.explicit || !message || message.is_read || opened.current) return
    opened.current = true
    markRead(messageRef(message))
  }, [props.explicit, message, markRead])

  const login = signInNotice(message, t)
  const receipt = subscriptionNotice(message, t)
  const title =
    login?.title ||
    receipt?.title ||
    fieldText(message, language, 'title') ||
    t('Untitled message')
  const content = interpolateDisplayName(
    fieldText(message, language, 'content'),
    user?.display_name || user?.username || ''
  )
  const parts = displayParts(content, title)
  const automatic = Boolean(
    message?.source && message.source !== 'mail_broadcast'
  )
  const updates = [...new Set(historyList(message?.update_history))]
  return !message ? (
    <>
      <Button
        className='m-2 w-fit @2xl/inbox:hidden'
        variant='ghost'
        size='sm'
        onClick={props.onBack}
      >
        <ArrowLeft />
        {t('Back to list')}
      </Button>
      <InboxNotice
        loading={isLoading}
        error={isError}
        onRetry={() => void refetch()}
      >
        {t('Message not found')}
      </InboxNotice>
    </>
  ) : (
    <div className='min-h-0 flex-1 overflow-auto'>
      <MessageArticle
        title={title}
        sender={t(messageSenderKey(message))}
        icon={
          <MessageCategoryIcon
            category={messageCategory(message)}
            source={message.source}
          />
        }
        tools={
          <div className='text-muted-foreground flex shrink-0 items-center gap-1 text-xs @max-2xl/inbox:-mx-1.5 @max-2xl/inbox:[&_button]:min-h-10 @max-2xl/inbox:[&_button]:min-w-10'>
            <Button
              className='me-auto gap-1 px-1.5 @2xl/inbox:hidden'
              size='sm'
              variant='ghost'
              aria-label={t('Back to list')}
              onClick={props.onBack}
            >
              <ArrowLeft />
              {t('Back to list')}
            </Button>
            {message && !message.is_read && !reading && (
              <Button
                variant='ghost'
                size='icon-sm'
                title={t('Mark as read')}
                aria-label={t('Mark as read')}
                onClick={() => markRead(messageRef(message))}
              >
                <MailOpen />
              </Button>
            )}
            {message &&
              (!message.source || message.source === 'mail_broadcast') &&
              (user?.role ?? 0) >= ROLE.ADMIN && (
                <Button
                  variant='ghost'
                  size='sm'
                  onClick={() => setEditing(true)}
                >
                  <Pencil />
                  <span className='@max-2xl/inbox:sr-only'>{t('Edit')}</span>
                </Button>
              )}

            <Button
              size='icon-sm'
              variant='ghost'
              title={t('Previous message')}
              aria-label={t('Previous message')}
              disabled={!props.previous}
              onClick={props.previous}
            >
              <ChevronLeft />
            </Button>
            <Button
              size='icon-sm'
              variant='ghost'
              title={t('Next message')}
              aria-label={t('Next message')}
              disabled={!props.next}
              onClick={props.next}
            >
              <ChevronRight />
            </Button>
          </div>
        }
        time={
          <>
            <span className='inline-flex flex-wrap items-center gap-1.5'>
              {automatic ? null : t('Published at')}
              <time
                className='tabular-nums'
                title={formatShanghaiTime(message.created_at)}
              >
                {formatShanghaiTime(message.created_at).replace(/^GMT\+8 /, '')}
              </time>
            </span>
            {updates.length > 0 && (
              <Popover>
                <PopoverTrigger
                  render={<Button variant='link' size='xs' className='px-0' />}
                >
                  <History />
                  {t('Update history')} ({updates.length})
                </PopoverTrigger>
                <PopoverContent className='max-h-64 w-fit overflow-auto text-xs leading-6'>
                  <strong>{t('Update history')}</strong>
                  {updates.map((time, index) => (
                    <div key={time}>
                      {t('Update {{index}}', { index: index + 1 })} ·{' '}
                      {formatShanghaiTime(time)}
                    </div>
                  ))}
                </PopoverContent>
              </Popover>
            )}
          </>
        }
        footer={
          message.updated_at > 0 &&
          updates.length > 0 && (
            <footer className='text-muted-foreground mt-9 flex flex-wrap justify-between gap-2 border-t pt-5 text-xs'>
              <span>
                {t('Updated at')} {formatShanghaiTime(message.updated_at)}
              </span>
              <span>{t('The latest correction date prevails.')}</span>
            </footer>
          )
        }
      >
        {login && (
          <>
            <p>{login.summary}</p>
            <div className='bg-muted/60 mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border px-4 py-3'>
              <span className='text-muted-foreground text-xs'>
                {t('Sign-in IP')}
              </span>
              <bdi
                dir='ltr'
                className='min-w-0 font-mono text-xs font-medium tracking-tight text-balance select-all sm:text-sm'
              >
                {login.ip}
              </bdi>
            </div>
            <p className='text-muted-foreground'>{login.advice}</p>
          </>
        )}
        {receipt && (
          <>
            <p>{receipt.summary}</p>
            {receipt.payment && <p>{receipt.payment}</p>}
          </>
        )}
        {!login && !receipt && (
          <>
            {parts.subtitle && <p>{parts.subtitle}</p>}
            {parts.body && (
              <HtmlContent
                content={parts.body}
                className='text-foreground [&_a]:text-primary text-sm leading-6 [&_a]:underline [&_p:last-child]:mb-0'
              />
            )}
          </>
        )}
        {message.source && automatic && (
          <AccountMessageLink message={message} />
        )}
      </MessageArticle>
      {editing && (
        <MessageEditor message={message} close={() => setEditing(false)} />
      )}
    </div>
  )
}
