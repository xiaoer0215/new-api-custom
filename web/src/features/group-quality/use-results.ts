/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'

import type { Run } from './quality'

export function useResultLabels() {
  const { t } = useTranslation()
  return {
    pass: t('Passed'),
    degraded: t('Degradation detected'),
    unknown: t('Inconclusive'),
    idle: t('Not tested'),
  }
}

export function useResults() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const labels = useResultLabels()
  const { clock, date, ratio } = useMemo(() => {
    const clock = new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    const date = new Intl.DateTimeFormat(locale, {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    const ratio = new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 1,
    })
    return { clock, date, ratio }
  }, [locale])
  const checks = {
    wheels: t('Two wheels'),
    pedals: t('Feet on pedals'),
    profile: t('Consistent side view'),
    pouch: t('Pelican beak'),
    candy: t('Candy puzzle'),
  }
  const grade = (run: Run, key: string) =>
    key === 'candy' ? run.candy?.status : run.criteria?.[key]?.grade
  const summary = (run?: Run) => {
    if (!run) return labels.idle
    if (run.status === 'pass') {
      return Object.keys(checks).every((key) => grade(run, key) === 'pass')
        ? t('All five checks passed')
        : labels.pass
    }
    if (run.status !== 'degraded') return labels.unknown
    const failures = {
      wheels: t('Wheel issue'),
      pedals: t('Pedal contact issue'),
      profile: t('Inconsistent side view'),
      pouch: t('Beak or pouch issue'),
      candy: t('Incorrect candy puzzle answer'),
    }
    const failed = Object.entries(failures)
      .filter(([key]) => ['fail', 'marginal'].includes(grade(run, key) ?? ''))
      .map(([, name]) => name)
    return failed.length ? failed.join(' · ') : labels.degraded
  }
  return {
    labels,
    checks,
    grade,
    summary,
    time: (seconds: number) => clock.format(seconds * 1000),
    stamp: (seconds: number) => date.format(seconds * 1000),
    percent: (v: number | null) => (v === null ? '—' : ratio.format(v)),
  }
}
