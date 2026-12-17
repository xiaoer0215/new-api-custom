/*
Copyright (C) 2023-2026 QuantumNous
*/
import { BadgeCheck, Info, Headset } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import {
  formatTime,
  ticketImages,
  translateTicketContent,
  type TicketMessage,
} from './ticket'

export function TicketMessages({
  messages,
  admin,
}: {
  messages: TicketMessage[]
  admin: boolean
}) {
  const { t } = useTranslation()
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages.length])
  return (
    <div
      ref={list}
      role='log'
      aria-label={t('Conversation history')}
      className='min-h-0 flex-1 space-y-4 overflow-auto px-3 py-4 sm:px-5'
    >
      {!messages.length && (
        <p className='text-muted-foreground py-8 text-center'>
          {t('暂无回复记录')}
        </p>
      )}
      {messages.map((m, index) => {
        const staff = m.sender_role === 'admin'
        const mine = admin === staff
        const name = staff ? t('Technical support') : m.sender_name || t('User')
        const time = formatTime(m.created_at)
        const text = translateTicketContent(
          m.content,
          t,
          m.sender_role === 'system'
        )
        const images = ticketImages(m.images)
        const newDay =
          !index ||
          formatTime(messages[index - 1].created_at).slice(0, 10) !==
            time.slice(0, 10)
        return (
          <div key={m.id}>
            {newDay && (
              <div className='text-muted-foreground mb-4 flex items-center justify-center gap-3 text-xs'>
                <span className='w-10 border-t' />
                {time.slice(0, 10)}
                <span className='w-10 border-t' />
              </div>
            )}
            {m.sender_role === 'system' ? (
              <div
                role='note'
                aria-label={t('System message')}
                className='bg-primary/6 text-foreground mx-auto flex w-fit max-w-xl items-start justify-center gap-2 rounded-lg px-3 py-2 text-xs leading-5'
              >
                <Info
                  aria-hidden
                  className='text-primary mt-0.5 size-4 shrink-0'
                />
                <span className='min-w-0 [overflow-wrap:anywhere]'>{text}</span>
                <time
                  className='text-muted-foreground shrink-0 tabular-nums'
                  title={time}
                >
                  {time.slice(-5)}
                </time>
              </div>
            ) : (
              <article
                className={cn(
                  'flex items-start gap-2.5',
                  mine && 'flex-row-reverse'
                )}
              >
                <span
                  className={cn(
                    'inline-grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold',
                    staff
                      ? 'bg-primary/10 text-primary ring-primary/15 ring-1'
                      : 'bg-primary/10 text-primary'
                  )}
                >
                  {staff ? (
                    <Headset className='size-4' />
                  ) : (
                    name.slice(0, 2).toUpperCase()
                  )}
                </span>
                <div
                  className={cn(
                    'flex min-w-0 max-w-[82%] flex-col gap-1.5',
                    mine ? 'items-end' : 'items-start'
                  )}
                >
                  <div
                    className={cn(
                      'flex min-h-6 max-w-full items-center gap-2 text-xs leading-5',
                      mine && 'flex-row-reverse'
                    )}
                  >
                    <span className='text-foreground inline-flex min-w-0 items-center gap-1 font-semibold'>
                      <span className='truncate'>{name}</span>
                      {staff && (
                        <BadgeCheck
                          aria-hidden
                          className='fill-primary text-primary-foreground size-4 shrink-0'
                        />
                      )}
                    </span>
                    <time
                      className='text-muted-foreground shrink-0 tabular-nums'
                      title={time}
                    >
                      {time.slice(-5)}
                    </time>
                  </div>
                  <div
                    className={cn(
                      'w-fit min-w-9 max-w-full rounded-lg border px-3 py-2 text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]',
                      mine
                        ? 'border-primary/10 bg-primary/[0.085] rounded-se-sm'
                        : 'bg-muted/70 border-border/60 rounded-ss-sm'
                    )}
                  >
                    {text}
                    {images.map((url) => (
                      <a
                        className='mt-1 block'
                        key={url}
                        href={url}
                        target='_blank'
                        rel='noreferrer'
                      >
                        <img
                          className='max-h-52 w-56 max-w-full rounded object-contain'
                          src={url}
                          alt={t('Attachment')}
                          onLoad={() => {
                            if (index === messages.length - 1 && list.current) {
                              list.current.scrollTop = list.current.scrollHeight
                            }
                          }}
                        />
                      </a>
                    ))}
                  </div>
                </div>
              </article>
            )}
          </div>
        )
      })}
    </div>
  )
}
