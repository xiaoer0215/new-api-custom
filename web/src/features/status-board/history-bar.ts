import type { KeyboardEvent } from 'react'

export type StatusKind = 'operational' | 'degraded' | 'outage' | 'unknown'

export function statusFromAvailability(availability: number): StatusKind {
  if (!Number.isFinite(availability)) return 'unknown'
  if (availability <= 60) return 'outage'
  if (availability < 90) return 'degraded'
  return 'operational'
}

export function navigateHistoryBar(event: KeyboardEvent<HTMLButtonElement>) {
  const current = event.currentTarget
  const bars = current.parentElement?.children
  if (!bars?.length) return
  const index = Array.prototype.indexOf.call(bars, current)
  let next: number
  switch (event.key) {
    case 'ArrowLeft':
      next = Math.max(0, index - 1)
      break
    case 'ArrowRight':
      next = Math.min(bars.length - 1, index + 1)
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = bars.length - 1
      break
    default:
      return
  }
  event.preventDefault()
  const target = bars[next] as HTMLButtonElement
  current.tabIndex = -1
  target.tabIndex = 0
  target.focus()
}
