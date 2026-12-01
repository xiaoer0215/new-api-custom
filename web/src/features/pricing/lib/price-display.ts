export function formatPricingAmount(
  value: number,
  locale?: string,
  perThousand = false,
  perRequest = false
): string {
  return new Intl.NumberFormat(locale, {
    style: 'decimal',
    minimumFractionDigits: 2,
    maximumFractionDigits: perThousand ? 20 : perRequest ? 4 : 2,
  }).format(perThousand ? Number(value.toPrecision(15)) : value)
}
