export function getPageCount(total: number, pageSize: number): number {
  if (total <= 0 || pageSize <= 0) return 1
  return Math.ceil(total / pageSize)
}

export function getPageRows<T>(rows: T[], page: number, pageSize: number): T[] {
  if (pageSize <= 0) return []
  const pageCount = getPageCount(rows.length, pageSize)
  const safePage = Math.max(1, Math.min(page, pageCount))
  const start = (safePage - 1) * pageSize
  return rows.slice(start, start + pageSize)
}
