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
                className='bg-creative/7 text-creative mx-auto flex w-fit max-w-xl items-start justify-center gap-2 rounded-lg px-3 py-2 text-xs leading-5'
              >
                <Info aria-hidden className='mt-0.5 size-4 shrink-0' />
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
                      ? 'bg-blue-100 text-blue-700 dark:bg-blue-400/20 dark:text-blue-200'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-400/15 dark:text-slate-200'
                  )}
                >
                  {staff ? (
                    <Headset aria-hidden className='size-4' />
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
                    <span
                      className={cn(
                        'inline-flex min-w-0 items-center gap-1 font-semibold',
                        staff
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-700 dark:text-slate-200'
                      )}
                    >
                      <span className='truncate'>{name}</span>
                      {staff && (
                        <BadgeCheck
                          aria-hidden
                          className='size-4 shrink-0 fill-blue-600 stroke-white dark:fill-blue-400 dark:stroke-slate-950'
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
                      mine ? 'rounded-se-sm' : 'rounded-ss-sm',
                      staff
                        ? 'border-transparent bg-[#edf2ff] text-[#1b305b] dark:bg-[#233454] dark:text-[#e1edff]'
                        : 'bg-muted border-transparent'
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
