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

export function buildAvailabilityBars(
  samples: AvailabilitySample[],
  now = Date.now(),
  count = 24
): AvailabilityBar[] {
  const hourMs = 60 * 60 * 1000
  const currentHour = Math.floor(now / hourMs) * hourMs
  const byHour = new Map<number, AvailabilitySample>()

  for (const sample of samples) {
    const timestamp =
      sample.ts < 1_000_000_000_000 ? sample.ts * 1000 : sample.ts
    const hour = Math.floor(timestamp / hourMs) * hourMs
    const existing = byHour.get(hour)
    if (!existing || sample.ts > existing.ts) byHour.set(hour, sample)
  }

  const firstHour = currentHour - (count - 1) * hourMs
  let lastRequest: { hour: number; successRate: number } | undefined
  for (const [hour, sample] of byHour) {
    if (hour < firstHour && (!lastRequest || hour > lastRequest.hour)) {
      lastRequest = { hour, successRate: sample.success_rate }
    }
  }
  return Array.from({ length: count }, (_, index) => {
    const hour = currentHour - (count - index - 1) * hourMs
    const sample = byHour.get(hour)
    if (sample) {
      lastRequest = { hour, successRate: sample.success_rate }
      return { ts: hour, successRate: sample.success_rate, hasRequest: true }
    }
    if (lastRequest && hour - lastRequest.hour < 48 * hourMs) {
      return {
        ts: hour,
        successRate: lastRequest.successRate,
        hasRequest: false,
      }
    }
    return { ts: hour, hasRequest: false }
  })
}
