import { Link } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { ReceiptText, ChevronDown, CircleHelp, MoveUpRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
import { getDocsUrl } from '@/lib/docs-url'

import type { PricingHistoryMarker } from '../lib/model-history'

const FAQ_ITEMS = [
  [
    'How are model prices calculated?',
    'Model prices are based on the official list price and the selected group. This page shows the resulting price for that group; changing the selector only changes the displayed prices.',
  ],
  [
    'How are cache read and cache write billed?',
    'Cache read and cache write are priced separately when rates are available for a model. A dash means that price is not configured or not supported.',
  ],
  [
    'Why does a model have multiple price tiers?',
    'Some models use different rates by context length, usage mode, or time window. Open the model details to see its official price tiers.',
  ],
  [
    'How are image and video models billed?',
    'Image and video models may be billed per request, image, second, or another usage unit. Open the model details for the available billing basis.',
  ],
  [
    'Does changing the group here update my API keys?',
    'No. This selector only changes the prices shown on this page. An API key continues to use its assigned group until you change the key settings.',
  ],
] as const

function getActivityMessage(entry: PricingHistoryMarker, t: TFunction) {
  if (entry.kind === 'model' && entry.field === 'Model') {
    return t('New model listed: {{model}}', { model: entry.name })
  }
  if (entry.kind === 'group') {
    return t('Group pricing updated: {{group}}', { group: entry.name })
  }
  return t('Model pricing updated: {{model}} · {{field}}', {
    model: entry.name,
    field: entry.field,
  })
}

export function PricingSketchFooter(props: {
  activity: PricingHistoryMarker[]
}) {
  const { t, i18n } = useTranslation()
  const { status } = useStatus()
  const [openQuestion, setOpenQuestion] = useState<number | null>(null)
  const locale = toIntlLocale(i18n.language)
  const month = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
  }).format(new Date())
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(value))

  return (
    <>
      <section className='mx-auto grid w-full max-w-[1440px] gap-5 px-4 pt-4 pb-12 sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]'>
        <div className='rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900'>
          <div className='mb-4 flex items-center gap-3'>
            <span className='grid size-9 shrink-0 place-items-center rounded-md bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'>
              <ReceiptText className='size-4' aria-hidden='true' />
            </span>
            <div>
              <h2 className='text-base font-bold text-slate-900 dark:text-slate-100'>
                {t('Billing guide')}
              </h2>
            </div>
          </div>
          <div className='divide-y divide-slate-200 dark:divide-slate-700'>
            {FAQ_ITEMS.map(([question, answer], index) => {
              const isOpen = openQuestion === index
              return (
                <div key={question} className='py-1'>
                  <button
                    type='button'
                    aria-expanded={isOpen}
                    onClick={() => setOpenQuestion(isOpen ? null : index)}
                    className={`flex w-full items-center gap-3 rounded-md px-2 py-3 text-left text-sm font-semibold transition-colors ${isOpen ? 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200' : 'text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800'}`}
                  >
                    <span
                      className={`grid size-6 shrink-0 place-items-center rounded border text-[11px] font-semibold tabular-nums ${isOpen ? 'border-rose-200 bg-white text-rose-700 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300' : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'}`}
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className='min-w-0 flex-1'>{t(question)}</span>
                    <ChevronDown
                      className={`size-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <div className='ml-11 flex gap-2.5 px-2 pt-2 pb-3 text-[13px] leading-6 text-slate-600 dark:text-slate-300'>
                      <CircleHelp
                        className='mt-1 size-4 shrink-0 text-rose-600 dark:text-rose-300'
                        aria-hidden='true'
                      />
                      <p>{t(answer)}</p>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className='rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900'>
          <div className='mb-3 flex items-center justify-between gap-3'>
            <h2 className='text-base font-bold text-slate-900 dark:text-slate-100'>
              {t('Recent price updates')}
            </h2>
            <span className='font-mono text-xs text-slate-500 dark:text-slate-400'>
              {month}
            </span>
          </div>
          {props.activity.length > 0 ? (
            <ol className='divide-y divide-dashed divide-slate-200 dark:divide-slate-700'>
              {props.activity.map((entry) => (
                <li
                  key={`${entry.kind}:${entry.name}:${entry.at}`}
                  className='grid grid-cols-[3.25rem_minmax(0,1fr)] gap-3 py-3 first:pt-1'
                >
                  <time
                    dateTime={entry.at}
                    className='pt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400'
                  >
                    {date(entry.at)}
                  </time>
                  <p className='text-[13px] leading-5 text-slate-700 dark:text-slate-200'>
                    {getActivityMessage(entry, t)}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className='py-6 text-sm text-slate-500 dark:text-slate-400'>
              {t('No recent price updates.')}
            </p>
          )}
          <Link
            to='/pricing'
            search={true}
            resetScroll={false}
            hash='price-activity'
            className='mt-2 inline-flex items-center gap-1 text-sm font-semibold text-slate-700 hover:text-slate-950 hover:underline dark:text-slate-300 dark:hover:text-white'
          >
            {t('View all price activity')}
            <MoveUpRight className='size-3.5' aria-hidden='true' />
          </Link>
        </div>
      </section>

      <footer className='border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'>
        <div className='mx-auto flex max-w-[1440px] flex-col gap-8 px-4 py-8 sm:px-6 md:flex-row md:items-start md:justify-between'>
          <div className='max-w-sm'>
            <div className='flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100'>
              <img
                src='/favicon.ico'
                alt=''
                width={28}
                height={28}
                className='size-7 object-contain'
              />
              {t('Model catalog')}
            </div>
            <p className='mt-3 text-sm leading-6 text-slate-500 dark:text-slate-400'>
              {t(
                'Browse model pricing, supported groups, and billing details.'
              )}
            </p>
          </div>
          <nav
            aria-label={t('Footer navigation')}
            className='grid grid-cols-2 gap-x-10 gap-y-6 sm:grid-cols-3'
          >
            {[
              {
                title: t('Product'),
                links: [
                  [t('Model prices'), '/pricing'],
                  [t('Online playground'), '/playground'],
                  [t('API documentation'), getDocsUrl(status?.docs_link)],
                ],
              },
              {
                title: t('Account'),
                links: [
                  [t('Console'), '/dashboard'],
                  [t('API keys'), '/keys'],
                ],
              },
              {
                title: t('Support'),
                links: [
                  [t('Price activity'), '/pricing', 'price-activity'],
                  [t('Service status'), '/status'],
                  [t('Telegram group'), 'https://t.me/xiaox1234567'],
                ],
              },
            ].map((column) => (
              <div key={column.title} className='flex flex-col gap-2'>
                <h3 className='mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400'>
                  {column.title}
                </h3>
                {column.links.map(([label, href, hash]) =>
                  href.startsWith('http') ? (
                    <a
                      key={href}
                      href={href}
                      target='_blank'
                      rel='noreferrer'
                      className='text-sm text-slate-700 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300'
                    >
                      {label}
                    </a>
                  ) : (
                    <Link
                      key={href}
                      to={
                        href as
                          | '/pricing'
                          | '/docs'
                          | '/playground'
                          | '/dashboard'
                          | '/keys'
                          | '/status'
                      }
                      search={hash ? true : undefined}
                      resetScroll={!hash}
                      hash={hash}
                      className='text-sm text-slate-700 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300'
                    >
                      {label}
                    </Link>
                  )
                )}
              </div>
            ))}
          </nav>
        </div>
        <div className='border-t border-slate-200 dark:border-slate-800'>
          <div className='mx-auto flex max-w-[1440px] flex-col gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:text-slate-400'>
            <span>© {new Date().getFullYear()}</span>
          </div>
        </div>
      </footer>
    </>
  )
}
