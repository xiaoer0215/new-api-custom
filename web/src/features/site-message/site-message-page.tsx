import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { CheckCheck, Inbox, Mail, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  ConsoleTabs,
  InboxLayout,
  InboxNotice,
  InboxPages,
  InboxSelect,
} from '@/components/console/inbox'
import { collectInboxItems } from '@/components/console/inbox-pages'
import { MessageListItem } from '@/components/console/message-layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuthStore } from '@/stores/auth-store'

import { getSiteMessages, markAllSiteMessagesRead } from './api'
import { MessageCategoryIcon } from './message-category'
import {
  categories,
  fieldText,
  formatShanghaiTime,
  matchesMessage,
  messageCategory,
  messageRef,
  messageSenderKey,
  signInNotice,
  subscriptionNotice,
  type MessageCategory,
} from './message-content'
import { MessageReader } from './message-reader'
import { inboxSearch, type InboxSearch } from './search'
import { useMessageLabels } from './use-message-labels'

const PAGE_SIZE = 10
export function SiteMessageListPage() {
  return <Mailbox />
}
export function SiteMessageDetailPage({ id }: { id: string }) {
  return <Mailbox id={id} />
}

function Mailbox({ id }: { id?: string }) {
  const { t, i18n } = useTranslation()
  const userId = useAuthStore((s) => s.auth.user?.id)
  const lang = i18n.resolvedLanguage || i18n.language
  const client = useQueryClient()
  const navigate = useNavigate()
  const search = inboxSearch.parse(useSearch({ strict: false }))
  const page = search.page || 1
  const labels = useMessageLabels()
  const [preview, setPreview] = useState(false)
  const filtered = !!(search.q || search.unread || search.category)
  const update = (changes: InboxSearch, replace = false) =>
    void navigate({
      to: '/console/site_message',
      search: { ...search, page: undefined, ...changes },
      replace,
    })
  const open = (ref: string, target = page) =>
    void navigate({
      to: '/console/site_message/$id',
      params: { id: ref },
      search: { ...search, page: target },
      replace: !!id,
    })
  const list = useQuery({
    queryKey: ['site-message', 'list', userId, filtered ? 'all' : page],
    queryFn: async ({ signal }) => {
      const load = async (p: number, size: number) => {
        const res = await getSiteMessages(p, size, signal)
        if (!res.success || !res.data) {
          throw new Error(res.message || t('Request failed'))
        }
        return {
          ...res.data,
          items: Array.isArray(res.data.items) ? res.data.items : [],
        }
      }
      if (!filtered) return load(page, PAGE_SIZE)
      let unread = 0
      const items = await collectInboxItems(async (p, size) => {
        const data = await load(p, size)
        unread = data.unread
        return data
      }, signal)
      return { items, total: items.length, unread }
    },
    staleTime: 15000,
    refetchOnWindowFocus: false,
  })
  const readAll = useMutation({
    mutationFn: async () => {
      const res = await markAllSiteMessagesRead()
      if (!res.success) {
        throw new Error(res.message || t('Failed to mark all messages as read'))
      }
    },
    onSuccess: () => {
      toast.success(t('All platform messages have been marked as read'))
      void client.invalidateQueries({ queryKey: ['site-message'] })
      if (search.unread) update({ page: 1 })
    },
  })
  const data = list.data
  // Opening an unread message marks it read. Keep its place until the
  // reader closes so that previous/next still have a current row.
  const matches = (data?.items || []).filter((item) => {
    const viewing = !!id && (messageRef(item) === id || String(item.id) === id)
    return matchesMessage(
      item,
      !!search.unread && !viewing,
      search.category || '',
      search.q || ''
    )
  })
  const count = filtered ? matches.length : data?.total || 0
  const currentPage = Math.min(page, Math.max(1, Math.ceil(count / PAGE_SIZE)))
  const offset = filtered ? (currentPage - 1) * PAGE_SIZE : 0
  const items = matches.slice(offset, offset + PAGE_SIZE)
  const selected = id || (preview && items[0] ? messageRef(items[0]) : '')
  const index = items.findIndex(
    (item) => messageRef(item) === selected || String(item.id) === selected
  )
  const move = (delta: number) => {
    const item = items[index + delta]
    if (index < 0) return
    if (item) return () => open(messageRef(item), currentPage)
    const target = currentPage + delta
    if (target < 1 || target > Math.ceil(count / PAGE_SIZE)) return
    return async () => {
      const start = (target - 1) * PAGE_SIZE
      let rows = matches.slice(start, start + PAGE_SIZE)
      if (!filtered) {
        try {
          const result = await client.fetchQuery({
            queryKey: ['site-message', 'list', userId, target],
            queryFn: async ({ signal }) => {
              const res = await getSiteMessages(target, PAGE_SIZE, signal)
              if (!res.success || !res.data) {
                throw new Error(res.message || t('Request failed'))
              }
              return res.data
            },
            staleTime: 15000,
          })
          rows = result.items || []
        } catch {
          toast.error(t('Request failed'))
          return
        }
      }
      const next = delta > 0 ? rows[0] : rows.at(-1)
      if (next) open(messageRef(next), target)
    }
  }
  return (
    <InboxLayout
      mailbox
      title={t('Message inbox')}
      open={!!id}
      onPreviewChange={setPreview}
      emptyState={
        !id &&
        !filtered &&
        list.isSuccess &&
        !count && <InboxNotice>{t('No platform messages')}</InboxNotice>
      }
      tabs={
        <ConsoleTabs
          label={t('Message list')}
          value={search.unread ? 'unread' : 'all'}
          onChange={(view) =>
            update({ unread: view === 'unread' || undefined })
          }
          views={[
            {
              value: 'all',
              label: t('All messages'),
              icon: <Inbox />,
              count: data?.total,
            },
            {
              value: 'unread',
              label: t('Unread'),
              icon: <Mail />,
              count: data?.unread,
            },
          ]}
        />
      }
      actions={
        <>
          <div className='flex min-w-0 flex-1 items-center gap-2'>
            <label className='relative min-w-0 flex-1 @3xl/inbox:w-48 @3xl/inbox:flex-none'>
              <Search className='text-muted-foreground absolute start-2.5 top-1/2 size-4 -translate-y-1/2' />
              <Input
                type='search'
                className='h-8 ps-8 text-[13px]'
                placeholder={t('Search title or content')}
                aria-label={t('Search title or content')}
                maxLength={250}
                value={search.q || ''}
                onChange={(e) =>
                  update({ q: e.target.value || undefined }, true)
                }
              />
            </label>
            <InboxSelect<MessageCategory | ''>
              label={t('Category')}
              value={search.category || ''}
              options={[
                {
                  label: t('All categories'),
                  value: '',
                  icon: <Inbox aria-hidden className='size-4' />,
                },
                ...categories.map((value) => ({
                  value,
                  label: labels[value],
                  icon: <MessageCategoryIcon category={value} />,
                })),
              ]}
              onChange={(category) =>
                update({ category: category || undefined })
              }
              className='max-w-[43%] data-[size=default]:h-8'
            />
          </div>
          <Button
            size='icon'
            variant='ghost'
            className='text-muted-foreground @4xl/inbox:w-auto @4xl/inbox:px-2'
            title={t('Mark all as read')}
            aria-label={t('Mark all as read')}
            disabled={!data?.unread || readAll.isPending}
            onClick={() => readAll.mutate()}
          >
            <CheckCheck />
            <span className='hidden @4xl/inbox:inline'>
              {t('Mark all as read')}
            </span>
          </Button>
        </>
      }
      list={
        <>
          {!items.length ? (
            <InboxNotice
              loading={list.isLoading}
              error={list.isError}
              onRetry={() => void list.refetch()}
            >
              {list.isError ? t('Request failed') : t('No platform messages')}
            </InboxNotice>
          ) : (
            <div
              key={currentPage}
              className='min-h-0 flex-1 space-y-1 overflow-auto p-2'
            >
              {items.map((item, i) => {
                const login = signInNotice(item, t)
                const receipt = subscriptionNotice(item, t)
                return (
                  <MessageListItem
                    key={item.id}
                    selected={i === index}
                    unread={!item.is_read}
                    onOpen={() => open(messageRef(item), currentPage)}
                    title={
                      login?.title ||
                      receipt?.title ||
                      fieldText(item, lang, 'title') ||
                      t('Untitled message')
                    }
                    sender={t(messageSenderKey(item))}
                    timestamp={formatShanghaiTime(item.created_at)}
                    icon={
                      <MessageCategoryIcon
                        category={messageCategory(item)}
                        source={item.source}
                      />
                    }
                  />
                )
              })}
            </div>
          )}
          {count > PAGE_SIZE && (
            <InboxPages
              page={currentPage}
              pageSize={PAGE_SIZE}
              total={count}
              onChange={(page) => update({ page })}
            />
          )}
        </>
      }
      detail={
        selected ? (
          <MessageReader
            key={`${userId}:${selected}`}
            id={selected}
            explicit={!!id}
            onBack={() => update({ page: currentPage }, true)}
            previous={move(-1)}
            next={move(1)}
          />
        ) : (
          <InboxNotice
            loading={list.isLoading}
            error={list.isError}
            onRetry={() => void list.refetch()}
          >
            {list.isError ? t('Request failed') : t('No matching records')}
          </InboxNotice>
        )
      }
    />
  )
}
