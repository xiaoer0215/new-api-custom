/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  X,
} from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { RichContent } from '@/components/rich-content'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatDateTimeObject } from '@/lib/time'
import { cn } from '@/lib/utils'
import {
  getAnnouncementKey,
  useNotificationStore,
} from '@/stores/notification-store'

import type { AnnouncementItem } from '../../types'

interface DashboardAnnouncementDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  announcements: AnnouncementItem[]
  index: number
  onIndexChange: (index: number) => void
  preview?: boolean
  source?: 'announcement' | 'top-notice'
  titleKey?: string
  subtitleKey?: string
}

export function DashboardAnnouncementDialog(
  props: DashboardAnnouncementDialogProps
) {
  const { t } = useTranslation()
  const checkboxId = useId()
  const detailsId = useId()
  const [dontShowAgain, setDontShowAgain] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const markAnnouncementsRead = useNotificationStore(
    (state) => state.markAnnouncementsRead
  )
  const announcement = props.announcements[props.index]
  const announcementKey = announcement ? getAnnouncementKey(announcement) : ''

  useEffect(() => {
    setDontShowAgain(false)
    setExpanded(false)
  }, [announcementKey, props.open])

  if (!announcement) return null

  const tones = {
    default: {
      label: t('General announcement'),
      className:
        'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200',
    },
    ongoing: {
      label: t('In progress'),
      className:
        'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200',
    },
    success: {
      label: t('Success'),
      className:
        'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
    },
    warning: {
      label: t('Warning'),
      className:
        'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200',
    },
    error: {
      label: t('Error'),
      className:
        'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-200',
    },
  }
  const tone = tones[announcement.type ?? 'default'] ?? tones.default
  const priorityLabels = {
    default: t('Routine update'),
    ongoing: t('Planned maintenance'),
    success: t('Service restored'),
    warning: t('Important information'),
    error: t('Service notice'),
  }
  const priorityLabel =
    priorityLabels[announcement.type ?? 'default'] ?? priorityLabels.default
  const safeHref =
    announcement.href?.startsWith('#') ||
    (announcement.href?.startsWith('/') &&
      !announcement.href.startsWith('//')) ||
    /^https?:\/\//i.test(announcement.href ?? '')
  const publishDate = announcement.publishDate
    ? new Date(announcement.publishDate)
    : null
  const dateText =
    publishDate && !Number.isNaN(publishDate.getTime())
      ? formatDateTimeObject(publishDate)
      : ''

  const recordRead = () => {
    if (dontShowAgain && !props.preview) {
      const source = props.source ?? 'announcement'
      const dialogKey = `dialog:${source}:${announcementKey}`
      markAnnouncementsRead(
        source === 'announcement' ? [announcementKey, dialogKey] : [dialogKey]
      )
    }
  }
  const close = () => {
    recordRead()
    props.onOpenChange(false)
  }
  const changeIndex = (index: number) => {
    recordRead()
    setExpanded(false)
    props.onIndexChange(index)
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => (open ? props.onOpenChange(true) : close())}
    >
      <DialogContent
        showCloseButton={false}
        overlayClassName='bg-slate-950/40 backdrop-blur-[3px]'
        className='dashboard-announcement-dialog flex max-h-[min(760px,var(--dialog-available-height,calc(100dvh-2rem)))] w-[calc(100%-1.5rem)] max-w-[560px] min-w-0 flex-col gap-0 overflow-hidden rounded-lg border border-slate-200 bg-white p-0 text-slate-950 shadow-2xl ring-0 sm:max-w-[560px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
      >
        <header className='flex shrink-0 items-start gap-3 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-700'>
          <span className='grid size-10 shrink-0 place-items-center rounded-md border border-[#ffe5df] bg-[#fff4f1] text-[#b73d30] dark:border-[#62423a] dark:bg-[#382b2b] dark:text-[#ffc0b3]'>
            <Megaphone className='size-[18px]' aria-hidden='true' />
          </span>
          <div className='min-w-0 flex-1 pt-0.5'>
            <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
              <DialogTitle className='text-xs font-semibold tracking-[0.08em] text-[#b73d30] dark:text-[#ffc0b3]'>
                {t(props.titleKey ?? 'System Announcements')}
              </DialogTitle>
              <Badge
                variant='outline'
                className={cn(
                  'h-5 rounded-sm px-1.5 text-[11px]',
                  tone.className
                )}
              >
                {priorityLabel}
              </Badge>
              <span
                className='text-muted-foreground text-xs tabular-nums'
                aria-label={t('Announcement {{current}} of {{total}}', {
                  current: props.index + 1,
                  total: props.announcements.length,
                })}
              >
                {String(props.index + 1).padStart(2, '0')} /{' '}
                {String(props.announcements.length).padStart(2, '0')}
              </span>
            </div>
            {dateText && (
              <time
                className='text-muted-foreground mt-1 block text-xs'
                dateTime={publishDate?.toISOString()}
              >
                {dateText}
              </time>
            )}
            <DialogDescription className='sr-only'>
              {t(props.subtitleKey ?? 'Latest platform updates and notices')}
            </DialogDescription>
          </div>
          <Button
            variant='ghost'
            size='icon'
            className='text-muted-foreground -mt-1 -mr-1 size-8'
            aria-label={t('Close')}
            onClick={close}
          >
            <X className='size-4' aria-hidden='true' />
          </Button>
        </header>

        <div
          key={announcementKey}
          className='dashboard-announcement-body min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-5 sm:px-6 sm:py-6'
        >
          {announcement.title && (
            <h2 className='text-[21px] leading-7 font-semibold tracking-tight sm:text-2xl'>
              {announcement.title}
            </h2>
          )}
          {announcement.summary && (
            <p className='mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300'>
              {announcement.summary}
            </p>
          )}
          <RichContent
            breaks
            content={announcement.content}
            className={cn(
              'min-w-0 text-sm leading-6 text-slate-700 wrap-anywhere dark:text-slate-300 [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_img]:h-auto [&_img]:max-w-full [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_li]:my-2 [&_li]:marker:text-[#d44e3e] [&_h1]:text-slate-950 [&_h2]:text-slate-950 [&_h3]:text-slate-950 dark:[&_h1]:text-slate-100 dark:[&_h2]:text-slate-100 dark:[&_h3]:text-slate-100 [&>:first-child]:mt-0',
              (announcement.title || announcement.summary) && 'mt-5'
            )}
          />
          {announcement.extra?.trim() && (
            <div className='mt-4'>
              <Button
                variant='ghost'
                size='sm'
                className='text-blue-700 hover:bg-blue-50 hover:text-blue-800 dark:text-blue-300 dark:hover:bg-blue-950 dark:hover:text-blue-200'
                aria-expanded={expanded}
                aria-controls={detailsId}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? t('Hide details') : t('Show details')}
                <ChevronDown
                  className={cn(
                    'size-3.5 transition-transform motion-reduce:transition-none',
                    expanded && 'rotate-180'
                  )}
                  aria-hidden='true'
                />
              </Button>
              <div
                id={detailsId}
                hidden={!expanded}
                className='bg-muted text-muted-foreground mt-3 rounded-md border p-3.5 text-sm leading-6 wrap-anywhere'
              >
                <RichContent breaks content={announcement.extra} />
              </div>
            </div>
          )}
        </div>

        <footer className='flex shrink-0 flex-col-reverse gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-slate-700 dark:bg-slate-800/60'>
          <div className='flex flex-wrap items-center justify-between gap-3 sm:justify-start'>
            <label
              htmlFor={checkboxId}
              className='text-muted-foreground inline-flex min-w-0 cursor-pointer items-center gap-2 text-xs leading-5'
            >
              <Checkbox
                id={checkboxId}
                checked={dontShowAgain}
                disabled={props.preview}
                onCheckedChange={(checked) =>
                  setDontShowAgain(checked === true)
                }
                className='size-3.5 shrink-0'
              />
              {t("Don't show this announcement again")}
            </label>
            {props.announcements.length > 1 && (
              <div className='flex items-center gap-1.5'>
                <Button
                  variant='outline'
                  size='icon'
                  className='size-8'
                  aria-label={t('Previous announcement')}
                  disabled={props.index === 0}
                  onClick={() => changeIndex(props.index - 1)}
                >
                  <ChevronLeft className='size-4' aria-hidden='true' />
                </Button>
                <Button
                  variant='outline'
                  size='icon'
                  className='size-8'
                  aria-label={t('Next announcement')}
                  disabled={props.index === props.announcements.length - 1}
                  onClick={() => changeIndex(props.index + 1)}
                >
                  <ChevronRight className='size-4' aria-hidden='true' />
                </Button>
              </div>
            )}
          </div>
          <div className='flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-2'>
            {safeHref && announcement.action && (
              <a
                href={announcement.href}
                target={
                  announcement.href?.startsWith('http') ? '_blank' : undefined
                }
                rel={
                  announcement.href?.startsWith('http')
                    ? 'noopener noreferrer'
                    : undefined
                }
                className='inline-flex min-h-9 max-w-full min-w-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium wrap-anywhere text-slate-700 transition-colors hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-700 [&>svg]:shrink-0'
              >
                {announcement.action}
                <ArrowUpRight className='size-3.5' aria-hidden='true' />
              </a>
            )}
            <Button
              onClick={close}
              className='h-9 rounded-md bg-[#d44e3e] px-3.5 text-white hover:bg-[#b73d30] focus-visible:border-[#d44e3e] focus-visible:ring-[#d44e3e]/30 dark:bg-[#f49383] dark:text-[#251813] dark:hover:bg-[#ffad9f]'
            >
              {t('Got it')}
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  )
}
