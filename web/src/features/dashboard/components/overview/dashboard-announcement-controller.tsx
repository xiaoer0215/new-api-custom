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
import { useEffect, useRef, useState } from 'react'

import { useAnnouncements } from '@/features/dashboard/hooks/use-status-data'
import type { AnnouncementItem } from '@/features/dashboard/types'
import {
  getAnnouncementKey,
  useNotificationStore,
} from '@/stores/notification-store'

import { DashboardAnnouncementDialog } from './dashboard-announcement-dialog'

const sessionDismissalPrefix = 'dashboard-announcement-dismissed:'

function wasDismissedThisSession(key: string): boolean {
  try {
    return (
      window.sessionStorage.getItem(`${sessionDismissalPrefix}${key}`) === '1'
    )
  } catch {
    return false
  }
}

function dismissThisSession(key: string): void {
  try {
    window.sessionStorage.setItem(`${sessionDismissalPrefix}${key}`, '1')
  } catch {
    // The dialog still closes when session storage is unavailable.
  }
}

export function DashboardAnnouncementController() {
  const { items, loading } = useAnnouncements()
  const readKeys = useNotificationStore((state) => state.readAnnouncementKeys)
  const [queue, setQueue] = useState<AnnouncementItem[]>([])
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)
  const initialized = useRef(false)

  useEffect(() => {
    if (loading || !items.length || initialized.current) return
    initialized.current = true

    const unreadItems = items.filter((item) => {
      const key = getAnnouncementKey(item)
      return !readKeys.includes(key) && !wasDismissedThisSession(key)
    })

    if (!unreadItems.length) return
    // Keep pagination stable when an announcement is marked read.
    setQueue(unreadItems)
    setOpen(true)
  }, [items, loading, readKeys])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      queue.forEach((item) => dismissThisSession(getAnnouncementKey(item)))
    }
    setOpen(nextOpen)
  }

  const handleIndexChange = (nextIndex: number) => {
    if (queue[index]) dismissThisSession(getAnnouncementKey(queue[index]))
    setIndex(nextIndex)
  }

  return (
    <DashboardAnnouncementDialog
      open={open && items.length > 0}
      onOpenChange={handleOpenChange}
      announcements={queue}
      index={index}
      onIndexChange={handleIndexChange}
    />
  )
}
