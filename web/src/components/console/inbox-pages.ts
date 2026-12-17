/*
Copyright (C) 2023-2026 QuantumNous
*/
// Older servers only paginate. Fetch extra pages on demand for filters they don't support.
export async function collectInboxItems<T>(
  fetchPage: (
    page: number,
    size: number
  ) => Promise<{ items: T[] | null; total: number }>,
  signal: AbortSignal
) {
  const rows: T[] = []
  let total = 0
  for (let page = 1; ; page++) {
    signal.throwIfAborted()
    const result = await fetchPage(page, 100)
    if (page === 1) total = Math.max(0, Number(result.total) || 0)
    signal.throwIfAborted()
    if (!Array.isArray(result.items) || result.items.length === 0) break
    rows.push(...result.items)
    if (rows.length >= total) break
  }
  return rows
}
