export type PricingHistoryMarker = {
  at: string
  kind: string
  name: string
  field: string
}

const RECENT_MODEL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

export function getRecentModelNames(
  history: PricingHistoryMarker[],
  now = Date.now(),
  batchLimit = 10
): Set<string> {
  const additions = new Map<string, number>()
  for (const entry of history) {
    if (entry.kind !== 'model' || entry.field !== 'Model') continue
    const at = Date.parse(entry.at)
    if (
      !Number.isFinite(at) ||
      at > now ||
      now - at >= RECENT_MODEL_WINDOW_MS
    ) {
      continue
    }
    const previous = additions.get(entry.name)
    if (previous === undefined || at < previous) additions.set(entry.name, at)
  }

  const batchNames = new Map<number, Set<string>>()
  for (const [name, at] of additions) {
    const names = batchNames.get(at) ?? new Set<string>()
    names.add(name)
    batchNames.set(at, names)
  }

  const recent = new Set<string>()
  for (const [name, at] of additions) {
    if ((batchNames.get(at)?.size ?? 0) < batchLimit) recent.add(name)
  }
  return recent
}
