export function formatUpstreamRatio(value: number | null | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return '—'
  }

  return `${Number(value.toPrecision(4))}×`
}
