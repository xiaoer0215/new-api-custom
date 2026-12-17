/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useTranslation } from 'react-i18next'

export function useMessageLabels() {
  const { t } = useTranslation()
  return {
    announcement: t('Platform announcement'),
    feature: t('Feature update'),
    billing: t('Billing notice'),
    security: t('Account security'),
    service: t('Service notice'),
  }
}
