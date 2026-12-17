import { describe, expect, test } from 'vitest'

import {
  getLogCleanupDateDaysAgo,
  getLogCleanupMaxDate,
  isLogCleanupTimestampAllowed,
  LOG_RETENTION_DAYS,
} from '../log-retention'

describe('log retention window', () => {
  test('accepts the 90-day boundary and rejects newer cleanup cutoffs', () => {
    const now = Date.UTC(2026, 11, 17, 12, 0, 0)
    const minTimestamp = Math.floor(
      (now - LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000) / 1000
    )

    expect(isLogCleanupTimestampAllowed(minTimestamp, now)).toBe(true)
    expect(isLogCleanupTimestampAllowed(minTimestamp + 1, now)).toBe(false)
  })

  test('sets the picker ceiling at 90 days and quick choices before it', () => {
    const now = new Date(2026, 11, 17, 12, 0, 0)
    const maxDate = getLogCleanupMaxDate(now)
    const quickChoice = getLogCleanupDateDaysAgo(90, now)

    expect(quickChoice.getTime()).toBeLessThan(maxDate.getTime())
  })
})
