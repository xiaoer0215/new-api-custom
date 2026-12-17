export const LOG_RETENTION_DAYS = 90

const millisecondsPerDay = 24 * 60 * 60 * 1000

export function getLogCleanupMaxDate(now = new Date()): Date {
  return new Date(now.getTime() - LOG_RETENTION_DAYS * millisecondsPerDay)
}

export function getLogCleanupDateDaysAgo(days: number, now = new Date()): Date {
  const date = new Date(now.getTime() - days * millisecondsPerDay)
  date.setHours(0, 0, 0, 0)
  return date
}

export function isLogCleanupTimestampAllowed(
  timestamp: number,
  now = Date.now()
): boolean {
  return (
    Number.isFinite(timestamp) &&
    timestamp <=
      Math.floor((now - LOG_RETENTION_DAYS * millisecondsPerDay) / 1000)
  )
}
