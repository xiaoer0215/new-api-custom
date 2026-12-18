/*
Copyright (C) 2023-2026 QuantumNous
*/
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function MessageListItem(props: {
  title: string
  sender: string
  icon: ReactNode
  selected: boolean
  unread: boolean
  timestamp?: string
  badge?: ReactNode
  metadata?: ReactNode
  onOpen: () => void
}) {
  const { t } = useTranslation()
  return (
    <Button
      variant='ghost'
      aria-current={props.selected ? 'true' : undefined}
      title={
        props.timestamp ? `${props.title} · ${props.timestamp}` : props.title
      }
      onClick={props.onOpen}
      className={cn(
        'h-auto w-full min-w-0 items-start justify-start gap-3 p-3 text-start whitespace-normal',
        props.selected &&
          'bg-primary/6 hover:bg-primary/8 dark:hover:bg-primary/10'
      )}
    >
      <span className='mt-0.5 shrink-0 [&_svg]:size-[18px]'>{props.icon}</span>
      <span className='grid min-w-0 flex-1 gap-1'>
        <span className='flex min-w-0 items-start justify-between gap-2'>
          <strong className='line-clamp-2 font-semibold [overflow-wrap:anywhere]'>
            {props.title}
          </strong>
          {props.unread && (
            <span
              role='img'
              aria-label={t('Unread')}
              className='mt-1.5 size-2 shrink-0 rounded-full bg-(--unread)'
            />
          )}
        </span>
        <span className='text-muted-foreground flex min-w-0 items-center justify-between gap-1.5 text-xs font-normal'>
          <span className='truncate' title={props.sender}>
            {props.sender}
          </span>
          {props.badge}
        </span>
        {props.metadata && (
          <span className='text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs font-normal'>
            {props.metadata}
          </span>
        )}
      </span>
    </Button>
  )
}

export function MessageArticle(props: {
  title: string
  sender: string
  icon: ReactNode
  time: ReactNode
  tools?: ReactNode
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <article className='w-full min-w-0 p-4 [overflow-wrap:anywhere] @2xl/inbox:p-7 @5xl/inbox:p-9'>
      <header className='border-b pb-5'>
        <div className='flex flex-col-reverse items-stretch justify-between gap-3 @2xl/inbox:flex-row @2xl/inbox:items-start'>
          <h2 className='min-w-0 flex-auto text-base leading-6 font-semibold tracking-tight @2xl/inbox:basis-44'>
            {props.title}
          </h2>
          {props.tools}
        </div>
        <div className='text-muted-foreground mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs'>
          <span className='text-foreground inline-flex items-center gap-1.5 font-medium'>
            {props.icon}
            {props.sender}
          </span>
          {props.time}
        </div>
      </header>
      <section className='mt-6 max-w-[76ch] text-sm leading-6 [&_img]:max-w-full [&_p:not(:last-child)]:mb-2 [&_table]:block [&_table]:overflow-auto'>
        {props.children}
      </section>
      {props.footer}
    </article>
  )
}
