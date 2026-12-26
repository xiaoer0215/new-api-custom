import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  getServerErrorMessage,
  isServerErrorCancelled,
} from '@/lib/server-error-message'

export function ReportFailure({
  error,
  retry,
}: {
  error: unknown
  retry: () => void
}) {
  const { t } = useTranslation()
  const fallback = t('Unable to load cost report.')
  return (
    <div
      role='alert'
      className='flex flex-wrap items-center gap-2 rounded-lg border p-4 text-sm text-[var(--negative)]'
    >
      <span className='min-w-0 wrap-anywhere'>
        {isServerErrorCancelled(error)
          ? fallback
          : getServerErrorMessage(error, fallback)}
      </span>
      <Button variant='outline' size='sm' onClick={retry}>
        {t('Retry')}
      </Button>
    </div>
  )
}

export function ReportPanel(props: {
  close: () => void
  comparing: boolean
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) props.close()
      }}
    >
      <SheetContent className='margin-rules-sheet w-full gap-0 sm:max-w-[540px]'>
        <div className='border-b py-4 pr-12 pl-5'>
          <SheetTitle>
            {props.comparing
              ? t('Period comparison')
              : t('Reconciliation rules')}
          </SheetTitle>
          <SheetDescription className='mt-1 text-xs'>
            {t('Billing currency')} USD · {t('Beijing time (UTC+8)')}
          </SheetDescription>
        </div>
        <div className='min-h-0 flex-1 space-y-5 overflow-y-auto p-4 text-sm leading-6 sm:p-5'>
          {props.children ?? (
            <>
              <div>
                <h3 className='mb-1 font-semibold'>
                  {t('Margin after affiliate allocation')}
                </h3>
                <p>
                  {t(
                    'Margin after commission = user spend − upstream cost − allocated commission. Margin rate is calculated against user spend.'
                  )}
                </p>
                <p className='quiet mt-2'>
                  {t(
                    'Totals and trends use reconciled calls. If none are reconciled, available amounts are shown and missing amounts remain blank. Channel tests are excluded.'
                  )}
                </p>
              </div>
              <div>
                <h3 className='mb-1 font-semibold'>
                  {t('Monthly equivalent')}
                </h3>
                <p>{t('Period total ÷ days in period × days in month')}</p>
                <p className='quiet mt-2'>
                  {t(
                    'Calendar days include days without calls. Projections are for reference only and do not affect billing or commissions.'
                  )}
                </p>
              </div>
              <div>
                <h3 className='mb-1 font-semibold'>{t('Top-up allocation')}</h3>
                <p>
                  {t(
                    'Commission is allocated as credits are used, based on the commission recorded for each top-up. This does not charge the user again.'
                  )}
                </p>
              </div>
              <div>
                <h3 className='mb-1 font-semibold'>{t('Upstream sources')}</h3>
                <p>
                  {t(
                    'Upstream costs come from billing data recorded with each call. Missing costs are never counted as zero.'
                  )}
                </p>
              </div>
            </>
          )}
        </div>
        <div className='flex justify-end border-t p-4'>
          <Button variant='outline' size='sm' onClick={props.close}>
            {t('Close')}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
