/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import {
  Inbox,
  Plus,
  RefreshCw,
  Search,
  TicketCheck,
  UserRound,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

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
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import {
  STATUS_META,
  PRIORITY_META,
  STATUS_OPTIONS,
  categoryLabel,
  formatTime,
  getRef,
  isUnread,
  notifyTicketUnreadChanged,
  ticketSearch,
  type Ticket,
  type TicketSearch,
} from './ticket'
import { TicketCreate } from './ticket-create'
import { TicketThread } from './ticket-thread'

const PAGE_SIZE = 10
export function TicketPage({ ticketRef = '' }: { ticketRef?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const search = ticketSearch.parse(useSearch({ strict: false }))
  const client = useQueryClient()
  const user = useAuthStore((s) => s.auth.user)
  const admin = Number(user?.role) >= ROLE.ADMIN
  const adminMode = admin && search.ticketView !== 'self'
  const [create, setCreate] = useState(false)
  const [preview, setPreview] = useState(false)
  const page = search.page || 1
  const url = adminMode ? '/api/ticket/admin/' : '/api/ticket/self'
  const list = useQuery({
    queryKey: [
      'ticket',
      'list',
      user?.id,
      url,
      search.unread ? 'unread' : page,
      search.q,
      search.status,
    ],
    queryFn: async ({ signal }) => {
      const load = async (p: number, size: number) => {
        const { data } = await api.get(url, {
          signal,
          disableDuplicate: true,
          params: {
            p,
            page_size: size,
            keyword: search.q?.trim(),
            status: search.status || 'all',
          },
        })
        if (!data.success) throw new Error(data.message || t('Request failed'))
        return {
          items: (Array.isArray(data.data?.items)
            ? data.data.items
            : []) as Ticket[],
          total: Number(data.data?.total || 0),
        }
      }
      if (!search.unread) return load(page, PAGE_SIZE)
      const all = await collectInboxItems(load, signal)
      const items = all.filter((item) => isUnread(item, adminMode))
      return { items, total: items.length }
    },
    staleTime: Infinity,
  })
  const summary = useQuery({
    queryKey: [
      'ticket',
      'summary',
      adminMode ? user?.role : ROLE.USER,
      user?.id,
    ],
    queryFn: async () => {
      const res = await api.get(
        adminMode ? '/api/ticket/admin/summary' : '/api/ticket/self/summary'
      )
      return res.data
    },
    staleTime: Infinity,
  })
  const update = (params: TicketSearch, replace = false) =>
    void navigate({
      to: '/ticket',
      search: { ...search, page: undefined, ...params },
      replace,
    })
  const open = (ref: string, filters: TicketSearch = search) =>
    void navigate({
      to: '/ticket/$ticketId',
      params: { ticketId: ref },
      search: filters,
    })
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['ticket'] })
  }
  const count = list.data?.total || 0
  const currentPage = Math.min(page, Math.max(1, Math.ceil(count / PAGE_SIZE)))
  const offset = search.unread ? (currentPage - 1) * PAGE_SIZE : 0
  const items = list.data?.items.slice(offset, offset + PAGE_SIZE) || []
  const selected = ticketRef || (preview && items[0] ? getRef(items[0]) : '')
  const firstVisit =
    !ticketRef &&
    !search.q &&
    !search.status &&
    !search.unread &&
    list.isSuccess &&
    count === 0
  const today = formatTime(Date.now() / 1000).slice(0, 10)
  const searchBox = (
    <label className='relative block'>
      <Search className='text-muted-foreground absolute start-2.5 top-1/2 size-4 -translate-y-1/2' />
      <Input
        type='search'
        aria-label={t('Search tickets')}
        maxLength={250}
        placeholder={t('Search tickets')}
        className='h-8 ps-8 text-[13px]'
        value={search.q || ''}
        onChange={(e) => update({ q: e.target.value || undefined }, true)}
      />
    </label>
  )
  const empty = (
    <InboxNotice
      loading={list.isLoading}
      error={list.isError}
      onRetry={refresh}
    >
      {list.isError ? t('Request failed') : t('No matching records')}
    </InboxNotice>
  )
  return (
    <>
      <InboxLayout
        title={t('Ticket center')}
        open={!!ticketRef}
        onPreviewChange={setPreview}
        emptyState={
          firstVisit && (
            <div className='flex w-full flex-col items-center justify-center gap-3 px-5 text-center'>
              <div className='bg-primary/10 text-primary grid size-14 place-items-center rounded-xl'>
                <TicketCheck className='size-7' />
              </div>
              <h2 className='text-lg font-semibold'>{t('No tickets')}</h2>
              <Button variant='outline' onClick={() => setCreate(true)}>
                <Plus />
                {t('新建工单')}
              </Button>
            </div>
          )
        }
        tabs={
          admin && (
            <ConsoleTabs
              label={t('Ticket center')}
              value={adminMode ? 'admin' : 'self'}
              views={[
                { label: t('Manage tickets'), value: 'admin', icon: <Inbox /> },
                { label: t('My tickets'), value: 'self', icon: <UserRound /> },
              ]}
              onChange={(value) =>
                update({
                  ticketView: value === 'self' ? 'self' : 'admin',
                  unread: undefined,
                  status: undefined,
                  q: undefined,
                })
              }
            />
          )
        }
        actions={
          <>
            <div className='hidden w-48 min-w-0 @3xl/inbox:block'>
              {searchBox}
            </div>
            <Button
              variant='outline'
              size='default'
              aria-label={t('Refresh')}
              disabled={list.isFetching}
              onClick={refresh}
            >
              <RefreshCw className={cn(list.isFetching && 'animate-spin')} />
              <span className='max-sm:hidden'>{t('Refresh')}</span>
            </Button>
            <Button size='default' onClick={() => setCreate(true)}>
              <Plus />
              {t('新建工单')}
            </Button>
          </>
        }
        list={
          <>
            <div className='shrink-0 space-y-2 border-b px-3 py-2'>
              <div className='@3xl/inbox:hidden'>{searchBox}</div>

              <div className='flex flex-wrap items-center justify-between gap-1 text-xs'>
                <div className='flex items-center gap-2'>
                  <button
                    type='button'
                    className={cn(
                      'h-7',
                      !search.unread && 'text-brand-ink font-semibold'
                    )}
                    aria-pressed={!search.unread}
                    onClick={() => update({ unread: undefined })}
                  >
                    {t('All')}{' '}
                    {!search.unread && (
                      <span className='bg-brand/10 ms-1 rounded px-1'>
                        {count}
                      </span>
                    )}
                  </button>
                  <button
                    type='button'
                    className={cn(
                      'h-7',
                      search.unread && 'text-brand-ink font-semibold'
                    )}
                    aria-pressed={!!search.unread}
                    onClick={() => update({ unread: true })}
                  >
                    {t('Unread')}{' '}
                    <span className='bg-muted ms-1 rounded px-1'>
                      {summary.data?.data?.unread_count || 0}
                    </span>
                  </button>
                </div>
                <InboxSelect
                  label={t('Status')}
                  value={search.status || 'all'}
                  options={STATUS_OPTIONS.map((item) => ({
                    value: item.value,
                    label: t(item.label),
                  }))}
                  onChange={(value) =>
                    update({
                      status:
                        value === 'all'
                          ? undefined
                          : (value as TicketSearch['status']),
                    })
                  }
                />
              </div>
            </div>
            {!items.length ? (
              <div className='flex min-h-0 flex-1'>{empty}</div>
            ) : (
              <div
                className='min-h-0 flex-1 space-y-1 overflow-auto p-2'
                key={currentPage}
              >
                {items.map((item) => {
                  const active =
                    getRef(item) === selected || String(item.id) === selected
                  const meta = STATUS_META[item.status] || STATUS_META.open
                  const time = formatTime(item.last_reply_at || item.created_at)
                  return (
                    <MessageListItem
                      key={item.id}
                      onOpen={() => open(getRef(item))}
                      selected={active}
                      unread={isUnread(item, adminMode)}
                      title={item.title}
                      icon={
                        <TicketCheck
                          className={
                            active ? 'text-brand-ink' : 'text-muted-foreground'
                          }
                        />
                      }
                      sender={`${categoryLabel(item.category, t)} · ${t('Priority')} ${t(PRIORITY_META[item.priority]?.label || item.priority)}`}
                      timestamp={time}
                      badge={
                        <span
                          className={cn(
                            'max-w-[45%] truncate rounded-md px-2 py-0.5 text-xs leading-4 font-medium',
                            meta.cls
                          )}
                        >
                          {t(meta.label)}
                        </span>
                      }
                      metadata={
                        <>
                          {adminMode && item.username && (
                            <span
                              className='max-w-[36%] truncate'
                              title={item.username}
                            >
                              {item.username} ·
                            </span>
                          )}
                          <span className='truncate'>#{getRef(item)}</span>
                          <time
                            title={time}
                            className='ms-auto shrink-0 tabular-nums'
                          >
                            {time.slice(0, 10) === today
                              ? time.slice(-5)
                              : time.slice(5, 10)}
                          </time>
                        </>
                      }
                    />
                  )
                })}
              </div>
            )}
            {count > PAGE_SIZE && (
              <InboxPages
                page={currentPage}
                total={count}
                pageSize={PAGE_SIZE}
                onChange={(page) => update({ page })}
              />
            )}
          </>
        }
        detail={
          selected ? (
            <TicketThread
              key={`${user?.id}:${url}${selected}`}
              admin={adminMode}
              ticketRef={selected}
              explicit={!!ticketRef}
              onBack={() => update({ page: currentPage })}
            />
          ) : (
            empty
          )
        }
      />
      {create && (
        <TicketCreate
          admin={adminMode}
          onClose={() => setCreate(false)}
          onCreated={(ref) => {
            setCreate(false)
            refresh()
            notifyTicketUnreadChanged()
            open(ref, { ticketView: search.ticketView })
          }}
        />
      )}
    </>
  )
}
