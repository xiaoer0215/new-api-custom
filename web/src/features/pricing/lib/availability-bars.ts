export type AvailabilitySample = {
  ts: number
  success_rate: number
}

export type AvailabilityBar = {
  ts: number
  successRate?: number
  hasRequest: boolean
}

export const catalogBarCount = 22

export function catalogActivityRank(
  samples: AvailabilitySample[],
  now: number
): number {
  const bars = buildAvailabilityBars(samples, now, catalogBarCount)
  if (bars.some((bar) => bar.hasRequest)) return 2
  return bars.some((bar) => bar.successRate !== undefined) ? 1 : 0
}

const hourMs = 3_600_000
export const availabilityCarryMs = 48 * hourMs

// Use the last measured rate per bucket. Only measurements can extend the
// 48-hour carry window, irrespective of how many hours a bar represents.
export function buildAvailabilityBars(
  samples: AvailabilitySample[],
  now = Date.now(),
  count = 24,
  hoursPerBar = 1
): AvailabilityBar[] {
  const end = Math.floor(now / hourMs) * hourMs
  const step = hoursPerBar * hourMs
  const start = end + hourMs - count * step
  const measured = new Map<number, { ts: number; rate: number }>()
  for (const sample of samples) {
    const ts = sample.ts < 1e12 ? sample.ts * 1000 : sample.ts
    const rate = sample.success_rate
    if (
      !Number.isFinite(ts) ||
      ts > now ||
      !Number.isFinite(rate) ||
      rate < 0 ||
      rate > 100
    ) {
      continue
    }
    // Only the last measurement before the visible range can seed it.
    const index = Math.max(-1, Math.floor((ts - start) / step))
    const existing = measured.get(index)
    if (!existing || ts > existing.ts) measured.set(index, { ts, rate })
  }
  let last = measured.get(-1)
  return Array.from({ length: count }, (_, index) => {
    const ts = start + index * step
    const sample = measured.get(index)
    if (sample) {
      last = sample
      return { ts: sample.ts, successRate: sample.rate, hasRequest: true }
    }
    const lastHour = ts + step - hourMs
    if (
      last &&
      lastHour - Math.floor(last.ts / hourMs) * hourMs < availabilityCarryMs
    ) {
      return { ts, successRate: last.rate, hasRequest: false }
    }
    return { ts, hasRequest: false }
  })
}

export function buildWeeklyAvailabilityBars(
  samples: AvailabilitySample[],
  now = Date.now()
): AvailabilityBar[] {
  return buildAvailabilityBars(samples, now, 28, 6)
}
