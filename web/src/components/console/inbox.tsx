/*
Copyright (C) 2023-2026 QuantumNous
*/
import { ChevronLeft, ChevronRight, Inbox, Loader2 } from 'lucide-react'
import { useCallback, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Main } from '@/components/layout/components/main'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

type View = { value: string; label: string; icon?: ReactNode; count?: number }

export function ConsoleTabs(props: {
  label: string
  value: string
  views: View[]
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <Tabs
      value={props.value}
      onValueChange={props.onChange}
      className={cn('console-tabs min-w-0', props.className)}
    >
      <TabsList
        variant='line'
        aria-label={props.label}
        className='max-w-full justify-start gap-3 overflow-x-auto p-0 group-data-horizontal/tabs:h-10 sm:gap-5'
      >
        {props.views.map((view) => (
          <TabsTrigger
            key={view.value}
            value={view.value}
            className='text-foreground/80 data-active:text-primary dark:data-active:text-primary h-full min-w-max flex-none gap-2 rounded-none px-0.5 text-sm group-data-horizontal/tabs:after:bottom-0 data-active:font-semibold'
          >
            {view.icon}
            {view.label}
            {view.count !== undefined && (
              <span
                className={cn(
                  'rounded-sm px-1.5 text-xs tabular-nums',
                  view.value === props.value
                    ? 'bg-primary/10 text-primary'
                    : 'bg-muted text-muted-foreground'
                )}
              >
                {view.count}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

export function InboxSelect<T extends string>(props: {
  label: string
  value: T
  options: ReadonlyArray<{ value: T; label: string; icon?: ReactNode }>
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <Select
      value={props.value}
      items={props.options}
      onValueChange={(value) => {
        if (value !== null) props.onChange(value)
      }}
    >
      <SelectTrigger
        aria-label={props.label}
        className={cn('max-w-full min-w-0 gap-2 text-xs', props.className)}
      >
        <SelectValue className='min-w-0 truncate' />
      </SelectTrigger>
      <SelectContent
        align='end'
        alignItemWithTrigger={false}
        className='w-max max-w-[min(22rem,90vw)]'
      >
        {props.options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.icon ? (
              <span className='flex min-w-0 items-center gap-2'>
                {option.icon}
                <span className='truncate'>{option.label}</span>
              </span>
            ) : (
              option.label
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function InboxLayout(props: {
  title: string
  tabs?: ReactNode
  actions: ReactNode
  list: ReactNode
  detail: ReactNode
  open: boolean
  onPreviewChange: (visible: boolean) => void
  mailbox?: boolean
  emptyState?: ReactNode
}) {
  // Follow the same container query that lays out the panes, including sidebar changes.
  const { open, onPreviewChange } = props
  const observePreview = useCallback(
    (panel: HTMLElement | null) => {
      if (!panel || open) return
      const update = () => onPreviewChange(panel.offsetWidth > 0)
      update()
      const observer = new ResizeObserver(update)
      observer.observe(panel)
      return () => observer.disconnect()
    },
    [open, onPreviewChange]
  )
  return (
    <Main
      className={cn(
        'console-workspace @container/inbox w-full min-w-0 gap-3 p-3 sm:gap-4 sm:p-5',
        props.mailbox &&
          'grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]'
      )}
    >
      <header className='flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 @2xl/inbox:gap-x-6'>
        <h1 className='text-xl font-semibold tracking-tight sm:text-[23px] sm:leading-8'>
          {props.title}
        </h1>
        {props.tabs && (
          <div className='order-last min-w-0 basis-full @2xl/inbox:order-none @2xl/inbox:basis-auto @2xl/inbox:border-s @2xl/inbox:ps-5'>
            {props.tabs}
          </div>
        )}
        <div
          className={cn(
            'ms-auto flex items-center gap-2',
            props.mailbox &&
              'w-full min-w-0 max-w-full justify-end @2xl/inbox:w-auto'
          )}
        >
          {props.actions}
        </div>
      </header>
      <div
        className={cn(
          'bg-card text-card-foreground flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border',
          props.mailbox &&
            '@2xl/inbox:h-fit @2xl/inbox:max-h-full @2xl/inbox:min-h-[min(480px,100%)]'
        )}
      >
        {props.emptyState ? (
          props.emptyState
        ) : (
          <>
            <aside
              className={cn(
                'min-h-0 w-full min-w-0 shrink-0 flex-col @2xl/inbox:flex @2xl/inbox:border-e',
                open ? 'hidden' : 'flex',
                '@2xl/inbox:w-[clamp(15rem,30%,24rem)]'
              )}
            >
              {props.list}
            </aside>
            <section
              ref={observePreview}
              className={cn(
                'min-h-0 min-w-0 flex-1 flex-col @2xl/inbox:flex',
                open ? 'flex' : 'hidden'
              )}
            >
              {props.detail}
            </section>
          </>
        )}
      </div>
    </Main>
  )
}

export function InboxPages(props: {
  page: number
  total: number
  pageSize: number
  onChange: (page: number) => void
}) {
  const { t } = useTranslation()
  const pages = Math.max(1, Math.ceil(props.total / props.pageSize))
  if (!props.total) return null
  return (
    <footer className='text-muted-foreground flex min-h-11 shrink-0 items-center gap-2 border-t px-3 text-xs tabular-nums'>
      <span className='me-auto'>
        {t('Total')} {props.total}
      </span>
      <Button
        variant='ghost'
        size='icon-sm'
        aria-label={t('Previous')}
        disabled={props.page <= 1}
        onClick={() => props.onChange(props.page - 1)}
      >
        <ChevronLeft />
      </Button>
      <span>
        {props.page} / {pages}
      </span>
      <Button
        variant='ghost'
        size='icon-sm'
        aria-label={t('Next')}
        disabled={props.page >= pages}
        onClick={() => props.onChange(props.page + 1)}
      >
        <ChevronRight />
      </Button>
    </footer>
  )
}

export function InboxNotice(props: {
  loading?: boolean
  error?: boolean
  onRetry?: () => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div
      role={props.error ? 'alert' : 'status'}
      className='text-muted-foreground flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-auto p-5 text-center text-sm'
    >
      {props.loading ? (
        <Loader2 className='size-5 animate-spin' />
      ) : (
        <Inbox className='size-9 opacity-60' />
      )}
      {props.loading ? t('Loading...') : props.children}
      {props.error && props.onRetry && (
        <Button size='sm' variant='outline' onClick={props.onRetry}>
          {t('Retry')}
        </Button>
      )}
    </div>
  )
}
