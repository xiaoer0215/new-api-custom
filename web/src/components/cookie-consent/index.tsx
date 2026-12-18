import { Link } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import {
  clearAnalyticsCookies,
  enableConsentedAnalytics,
  saveCookieChoice,
  useCookieChoice,
} from './consent'

export function CookieConsent() {
  const { t, ready } = useTranslation()
  const choice = useCookieChoice()
  const analyticsEnabled = useRef(false)

  useEffect(() => {
    if (choice === 'analytics') {
      enableConsentedAnalytics()
      analyticsEnabled.current = true
      return
    }
    if (choice === 'necessary' || analyticsEnabled.current) {
      clearAnalyticsCookies()
    }
    if (analyticsEnabled.current) {
      analyticsEnabled.current = false
      // A loaded third-party script keeps running even after its tag is removed.
      if (
        document.querySelector(
          'script[data-cookie-consent="analytics"][data-activated="true"]'
        )
      ) {
        window.location.reload()
      }
    }
  }, [choice])

  if (!ready || choice) return null

  return (
    <section
      className='cookie-consent bg-card text-card-foreground fixed bottom-4 left-1/2 z-50 grid max-h-[calc(100svh-32px)] w-[calc(100%-32px)] max-w-[900px] -translate-x-1/2 gap-x-6 gap-y-3 overflow-y-auto rounded-md border p-4 shadow-sm sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto]'
      aria-label={t('Cookie settings')}
    >
      <div>
        <div className='mb-2 flex items-center gap-2'>
          <span className='bg-muted text-foreground grid size-7 shrink-0 place-items-center rounded-sm'>
            <ShieldCheck className='size-4' aria-hidden='true' />
          </span>
          <h2 className='flex-1 text-sm font-semibold'>
            {t('Your cookie choices')}
          </h2>
        </div>
        <p className='text-muted-foreground text-xs leading-6'>
          {t(
            'Essential cookies keep sign-in and security working. Optional analytics help us understand site usage and only run with your permission.'
          )}{' '}
          <Link
            to='/privacy-policy'
            className='text-foreground whitespace-nowrap underline underline-offset-4'
          >
            {t('Privacy Policy')}
          </Link>
        </p>
      </div>
      <div className='grid grid-cols-2 items-center gap-2 lg:self-center'>
        <Button
          variant='outline'
          className='h-auto min-h-8 px-2 py-2 text-xs whitespace-normal'
          onClick={() => saveCookieChoice('necessary')}
        >
          {t('Only necessary')}
        </Button>
        <Button
          className='h-auto min-h-8 px-2 py-2 text-xs whitespace-normal'
          onClick={() => saveCookieChoice('analytics')}
        >
          {t('Allow analytics')}
        </Button>
      </div>
    </section>
  )
}
