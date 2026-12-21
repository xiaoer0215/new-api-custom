const suffixes = ['', 'K', 'M', 'B', 'T', 'P', 'E']
const formatters = new Map<string, Intl.NumberFormat>()

/** Decimal counts with consistent suffixes, independent of the UI language. */
export function formatCompactCount(
  value: number,
  {
    maximumFractionDigits = 2,
    minimumFractionDigits = 0,
    locale = 'en-US',
  }: {
    maximumFractionDigits?: number
    minimumFractionDigits?: number
    locale?: Intl.LocalesArgument
  } = {}
): string {
  if (!Number.isFinite(value)) return '-'
  const key = `${locale}:${minimumFractionDigits}:${maximumFractionDigits}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits,
      maximumFractionDigits,
    })
    formatters.set(key, formatter)
  }
  // Promote before rounding so 999.995M is shown as 1B.
  const threshold = 1000 - 0.5 * 10 ** -maximumFractionDigits
  let unit = 0
  while (
    unit < suffixes.length - 1 &&
    Math.abs(value) / 1000 ** unit >= threshold
  ) {
    unit++
  }
  return formatter.format(value / 1000 ** unit) + suffixes[unit]
}
