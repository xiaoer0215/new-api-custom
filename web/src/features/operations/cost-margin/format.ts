import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'

export function useMarginFormat() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language) ?? 'en-US'
  return useMemo(() => {
    const usd = {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'narrowSymbol',
    } as const
    const regular = new Intl.NumberFormat(locale, usd)
    const fine = new Intl.NumberFormat(locale, {
      ...usd,
      maximumFractionDigits: 10,
    })
    const ratio = new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 1,
    })
    const day = new Intl.DateTimeFormat(locale, {
      month: '2-digit',
      day: '2-digit',
      timeZone: 'Asia/Shanghai',
    })
    return {
      locale,
      money(value: number | null, precise = true) {
        if (value == null) return '—'
        return (precise || Math.abs(value) < 0.01 ? fine : regular).format(
          value
        )
      },
      percent: (value: number | null) =>
        value == null ? '—' : ratio.format(value),
      date: (timestamp: number) => day.format(timestamp * 1000),
      periodLabels: [
        t('Today'),
        t('Last {{count}} days', { count: 7 }),
        t('Last {{count}} days', { count: 30 }),
        t('Current month'),
      ],
      metricLabels: [
        t('User spend'),
        t('Upstream cost'),
        t('Affiliate allocation'),
        t('Margin after affiliate allocation'),
      ],
    }
  }, [locale, t])
}
