import { Dialog } from '@base-ui/react/dialog'
import { Box, ChevronRight, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ModelUsage } from '@/features/dashboard/lib/overview-usage'
import { toIntlLocale } from '@/i18n/languages'
import { formatCredits, formatNumber } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'

export function ModelRanking(props: {
  rows: ModelUsage[]
  label: string
  onSelect: (name: string) => void
  color: string
  loading: boolean
  failed: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  })
  const row = (model: ModelUsage, i: number) => {
    const brand = resolveModelProvider(model.name)?.icon
    const name = model.name || t('Unknown')
    return (
      <button
        type='button'
        key={model.name}
        disabled={!model.name}
        title={model.name}
        aria-label={t('View usage logs for {{model}}', { model: name })}
        className='hover:bg-muted/60 grid w-full min-w-0 grid-cols-[14px_16px_minmax(0,1fr)_auto_auto] items-center gap-x-1.5 gap-y-1.5 rounded-sm py-2 text-start text-xs enabled:cursor-pointer sm:text-[13px]'
        onClick={() => props.onSelect(model.name)}
      >
        <span className='text-muted-foreground text-center text-[11px] tabular-nums'>
          {i + 1}
        </span>
        <span className='grid size-4 place-items-center' aria-hidden='true'>
          {brand ? (
            getLobeIcon(brand, 16)
          ) : (
            <Box className='text-muted-foreground size-4' />
          )}
        </span>
        <span className='truncate font-medium'>{name}</span>
        <span
          title={formatNumber(model.value, locale)}
          className='font-semibold tabular-nums'
        >
          {formatCredits(model.value)}
        </span>
        <span className='text-muted-foreground min-w-11 text-end text-xs tabular-nums'>
          {percent.format(model.share)}
        </span>
        <span className='bg-muted col-span-4 col-start-2 h-[5px] overflow-hidden rounded-xs'>
          <span
            className='block h-full rounded-xs'
            style={{
              backgroundColor: props.color,
              width: `${model.share * 100}%`,
              opacity: Math.max(0.67, 1 - i * 0.07),
            }}
          />
        </span>
      </button>
    )
  }
  return (
    <div className='overview-rank min-w-0 p-3.5 sm:px-5 sm:py-4'>
      <div className='flex min-h-8 flex-wrap items-center justify-between gap-2'>
        <h3 className='text-[15px] font-semibold'>{t('Model ranking')}</h3>
        <span className='text-muted-foreground me-auto text-xs'>
          {props.label} / {t('Share')}
        </span>
        <Dialog.Root>
          <Dialog.Trigger
            className='inline-flex items-center gap-0.5 text-xs font-medium text-blue-600 enabled:cursor-pointer disabled:opacity-50 dark:text-blue-400'
            disabled={!props.rows.length}
          >
            {t('All')}
            <ChevronRight className='size-3.5' />
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Backdrop className='fixed inset-0 z-50 bg-slate-950/30' />
            <Dialog.Popup className='overview-colors bg-popover text-popover-foreground fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[min(94vw,30rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-lg border p-4 shadow-lg'>
              <div className='flex items-center justify-between'>
                <Dialog.Title className='text-sm font-semibold'>
                  {t('Model ranking')} · {props.label}
                </Dialog.Title>
                <Dialog.Close
                  aria-label={t('Close')}
                  className='hover:bg-muted grid size-7 cursor-pointer place-items-center rounded-md'
                >
                  <X className='size-4' />
                </Dialog.Close>
              </div>
              <div className='min-h-0 overflow-y-auto px-1'>
                {props.rows.map(row)}
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
      {props.rows.length ? (
        <div className='mt-1'>{props.rows.slice(0, 5).map(row)}</div>
      ) : (
        <div className='text-muted-foreground grid min-h-24 place-items-center text-xs sm:min-h-40'>
          {props.loading
            ? t('Loading')
            : t(props.failed ? 'Failed to load' : 'No data available')}
        </div>
      )}
    </div>
  )
}
