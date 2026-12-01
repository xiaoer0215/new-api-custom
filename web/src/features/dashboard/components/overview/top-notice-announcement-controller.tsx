import { useRouterState } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { AnnouncementItem } from '@/features/dashboard/types'
import { useStatus } from '@/hooks/use-status'
import {
  getTopNoticeLocalizedContent,
  isTopNoticeActive,
  matchesTopNoticeRoute,
  normalizeTopNoticeItems,
} from '@/lib/top-notice'
import { getAnnouncementKey } from '@/stores/notification-store'

import { LatestAnnouncementDialog } from './latest-announcement-dialog'

export function TopNoticeAnnouncementController() {
  const { i18n } = useTranslation()
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const { status } = useStatus()
  const [open, setOpen] = useState(false)
  const currentNotice = useMemo(() => {
    if (!status?.top_notice_enabled) return null
    const now = new Date()
    return normalizeTopNoticeItems(status.top_notice_items)
      .filter(
        (item) =>
          isTopNoticeActive(item, now) &&
          matchesTopNoticeRoute(pathname, item.routes)
      )
      .sort(
        (a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime()
      )[0]
  }, [pathname, status?.top_notice_enabled, status?.top_notice_items])
  const announcement = useMemo<AnnouncementItem | null>(() => {
    if (!currentNotice) return null
    const warning =
      currentNotice.type === 'warning' || currentNotice.type === 'notice'
    return {
      id: currentNotice.id,
      content: getTopNoticeLocalizedContent(currentNotice, i18n.language) ?? '',
      content_en: currentNotice.contentEn,
      content_zh_tw: currentNotice.contentZh,
      publishDate: currentNotice.startAt,
      type: warning ? 'warning' : 'default',
    }
  }, [currentNotice, i18n.language])
  const announcementKey = announcement ? getAnnouncementKey(announcement) : ''

  useEffect(() => {
    setOpen(Boolean(announcementKey))
  }, [announcementKey])

  return (
    <LatestAnnouncementDialog
      open={open && announcement !== null}
      onOpenChange={setOpen}
      announcement={announcement}
      source='top-notice'
      titleKey='Warm tips'
    />
  )
}
