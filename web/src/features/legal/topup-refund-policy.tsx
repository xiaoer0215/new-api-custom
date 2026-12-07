import { useTranslation } from 'react-i18next'

import { getTopupRefundPolicy } from './api'
import { LegalDocument } from './legal-document'

export function TopupRefundPolicy() {
  const { t } = useTranslation()
  return (
    <LegalDocument
      title={t('Top-up and Refund Policy')}
      queryKey='topup-refund-policy'
      fetchDocument={getTopupRefundPolicy}
      emptyMessage={t('Not configured')}
    />
  )
}
