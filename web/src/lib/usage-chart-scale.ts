/*
Copyright (C) 2023-2026 QuantumNous
*/

// Four equal intervals leave room for labels on the compact usage charts.
export function usageChartScale(peak: number, wholeUnits = false) {
  const interval = Number.isFinite(peak) && peak > 0 ? peak / 4 : 0.25
  const magnitude = 10 ** Math.floor(Math.log10(interval))
  const fraction = interval / magnitude
  const step =
    ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].find((n) => n >= fraction) ?? 10) *
    magnitude
  const unit = wholeUnits ? Math.max(1, Math.ceil(step)) : step
  return { max: unit * 4, ticks: [0, unit, unit * 2, unit * 3, unit * 4] }
}

const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumSignificantDigits: 4,
})
const decimal = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 })

export function formatUsageTick(value: number) {
  if (value > 0 && value < 0.00001) {
    return Number(value.toPrecision(4)).toExponential()
  }
  return (value >= 1000 ? compact : decimal).format(value)
}
