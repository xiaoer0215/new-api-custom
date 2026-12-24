import { useTranslation } from 'react-i18next'

export function AffiliateRules({
  first,
  repeat,
  holdDays,
}: {
  first?: number
  repeat?: number
  holdDays?: number
}) {
  const { t } = useTranslation()

  return (
    <div className='space-y-5 text-sm leading-6'>
      <section className='space-y-2'>
        <h3 className='font-semibold'>
          {t('Commission eligibility and rates')}
        </h3>
        <p>
          {t(
            'Each friend’s first eligible paid recharge earns {{first}}%; subsequent recharges earn {{repeat}}%.',
            { first: first ?? '—', repeat: repeat ?? '—' }
          )}
        </p>
        <p>
          {t(
            'Historical commissions keep their recorded rates. Gift credits and redemption codes do not earn commission.'
          )}
        </p>
        <p>
          {t(
            'Commission is based on the amount actually paid. Balance payments and bonus multipliers are excluded. A valid referral relationship and an enabled referral account are required.'
          )}
        </p>
      </section>
      <section className='space-y-2'>
        <h3 className='font-semibold'>{t('When is commission credited?')}</h3>
        <p>
          {t(
            holdDays === 0
              ? 'The current hold period is 0 days. New eligible commissions are available immediately; existing commissions keep their original release dates.'
              : 'New eligible commissions are held for {{days}} days. Held earnings cannot be withdrawn or transferred. Each record shows its release date.',
            { days: holdDays ?? '—' }
          )}
        </p>
      </section>
      <section className='space-y-2'>
        <h3 className='font-semibold'>{t('How do withdrawals work?')}</h3>
        <p>
          {t(
            'Withdrawal channels and minimum amounts follow your current account settings.'
          )}
        </p>
        <p>
          {t(
            'Submitting a withdrawal deducts the requested amount from available earnings while it awaits review. Rejected requests return that amount. Approval alone does not mean payment is complete; no fixed review or payment time is guaranteed.'
          )}
        </p>
        <p>
          {t(
            'For partial withdrawals, the unpaid amount returns to your available earnings. Balance withdrawals credit only the amount paid. Direct transfers to balance are separate and take effect immediately when successful.'
          )}
        </p>
      </section>
      <section className='space-y-2'>
        <h3 className='font-semibold'>
          {t('What happens after a recharge refund?')}
        </h3>
        <p>
          {t(
            'A recorded full or partial recharge refund reverses the corresponding commission using the original order and commission rate. Held earnings are reduced first; already released earnings are deducted from available earnings.'
          )}
        </p>
        <p>
          {t(
            'If available earnings do not cover a reversal, the remainder is shown as an outstanding adjustment and deducted from future earnings. Withdrawals and transfers stay unavailable until it is cleared. Payments already sent are kept in the history; they are not recalled from the payment provider.'
          )}
        </p>
      </section>
    </div>
  )
}
