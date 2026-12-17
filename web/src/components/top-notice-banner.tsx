import { useRouterState } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useStatus } from '@/hooks/use-status'
import {
  getTopNoticeLocalizedContent,
  isTopNoticeActive,
  matchesTopNoticeRoute,
  normalizeTopNoticeItems,
  type TopNoticeType,
} from '@/lib/top-notice'
import { cn } from '@/lib/utils'

const styles: Record<TopNoticeType, string> = {
  info: 'bg-(--status-good)',
  notice: 'bg-sky-400',
  warning: 'bg-(--status-caution)',
}

export function TopNoticeBanner({ className }: { className?: string }) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const { i18n, t } = useTranslation()
  const { status } = useStatus()
  const [now, setNow] = useState(() => new Date())
  const [activeIndex, setActiveIndex] = useState(0)
  const enabled = Boolean(status?.top_notice_enabled)
  const items = useMemo(
    () =>
      normalizeTopNoticeItems(status?.top_notice_items).filter(
        (item) =>
          isTopNoticeActive(item, now) &&
          matchesTopNoticeRoute(pathname, item.routes)
      ),
    [now, pathname, status?.top_notice_items]
  )

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    setActiveIndex(0)
    if (items.length < 2) return

    const timer = window.setInterval(
      () => setActiveIndex((index) => (index + 1) % items.length),
      5000
    )
    return () => window.clearInterval(timer)
  }, [items.length])

  if (!enabled || items.length === 0) return null
  const localizedItems = items.map((item) => ({
    ...item,
    localizedContent: getTopNoticeLocalizedContent(item, i18n.language),
  }))
  const activeItem = localizedItems[activeIndex] ?? localizedItems[0]

  return (
    <div
      className={cn('site-top-notice', className)}
      role='region'
      aria-label={t('Announcements')}
    >
      <div className='mx-auto flex h-full w-full max-w-7xl items-center justify-center gap-3 overflow-hidden px-4 sm:px-6'>
        <span className='flex shrink-0 items-center gap-2 border-r border-white/20 pr-3 text-xs font-semibold'>
          <span
            className={cn(
              'size-1.5 rounded-full',
              styles[activeItem.type ?? 'info']
            )}
            aria-hidden='true'
          />
          <span className='hidden sm:inline'>{t('Announcements')}</span>
        </span>
        <div className='min-w-0 overflow-hidden text-xs font-medium sm:text-[13px]'>
          <div className='top-notice-mobile-marquee sm:hidden'>
            <div
              className={cn(
                'top-notice-mobile-track',
                localizedItems.length < 2 && 'top-notice-mobile-track-static'
              )}
            >
              {[0, 1].map((copy) => (
                <div
                  key={copy}
                  aria-hidden={copy === 1}
                  className='top-notice-mobile-segment'
                >
                  {localizedItems.map((item, index) => (
                    <span
                      key={`${copy}-${item.id ?? index}`}
                      className='flex shrink-0 items-center whitespace-nowrap'
                    >
                      <span>{item.localizedContent}</span>
                      {localizedItems.length > 1 ? (
                        <span className='mx-5 opacity-50' aria-hidden='true'>
                          ·
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className='hidden h-5 items-center overflow-hidden sm:flex'>
            <span
              key={activeItem.id ?? activeIndex}
              className={cn(
                'block truncate',
                localizedItems.length > 1 && 'top-notice-desktop-item'
              )}
            >
              {activeItem.localizedContent}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
