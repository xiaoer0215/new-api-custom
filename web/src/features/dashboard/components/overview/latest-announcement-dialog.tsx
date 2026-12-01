import {
  getAnnouncementKey,
  useNotificationStore,
} from '@/stores/notification-store'

import type { AnnouncementItem } from '../../types'
import { DashboardAnnouncementDialog } from './dashboard-announcement-dialog'

interface LatestAnnouncementDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  announcement: AnnouncementItem | null
  source?: 'announcement' | 'top-notice'
  titleKey?: string
  subtitleKey?: string
}

export function LatestAnnouncementDialog(props: LatestAnnouncementDialogProps) {
  const announcement = props.announcement
  const announcementKey = announcement ? getAnnouncementKey(announcement) : ''
  const source = props.source || 'announcement'
  const dialogReadKey = announcementKey
    ? `dialog:${source}:${announcementKey}`
    : ''
  const alreadyRead = useNotificationStore(
    (state) =>
      state.readAnnouncementKeys.includes(dialogReadKey) ||
      (source === 'announcement' &&
        state.readAnnouncementKeys.includes(announcementKey))
  )

  return (
    <DashboardAnnouncementDialog
      open={props.open && !alreadyRead}
      onOpenChange={props.onOpenChange}
      announcements={announcement ? [announcement] : []}
      index={0}
      onIndexChange={() => {}}
      source={source}
      titleKey={props.titleKey || 'Warm tips'}
      subtitleKey={props.subtitleKey}
    />
  )
}
