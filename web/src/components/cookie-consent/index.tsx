import { Link } from '@tanstack/react-router'
import { ShieldCheck, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import {
  COOKIE_CHOICE_KEY,
  COOKIE_SETTINGS_EVENT,
  clearAnalyticsCookies,
  enableConsentedAnalytics,
  readCookieChoice,
  saveCookieChoice,
  type CookieChoice,
} from './consent'

export function CookieConsent() {
  const { t, ready } = useTranslation()
  const [choice, setChoice] = useState(readCookieChoice)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    const openSettings = () => setEditing(true)
    window.addEventListener(COOKIE_SETTINGS_EVENT, openSettings)
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, openSettings)
  }, [])

  useEffect(() => {
    if (choice === 'analytics') enableConsentedAnalytics()
  }, [choice])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== COOKIE_CHOICE_KEY && event.key !== null) return
      const next = readCookieChoice()
      if (choice === 'analytics' && next !== 'analytics') {
        clearAnalyticsCookies()
        window.location.reload()
      } else setChoice(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [choice])

  const choose = (next: CookieChoice) => {
    saveCookieChoice(next)
    setChoice(next)
    setEditing(false)
    if (next === 'necessary') {
      clearAnalyticsCookies()
      if (choice === 'analytics') window.location.reload()
    }
  }

  if (!ready) return null

  if (choice && !editing) {
    return (
      <Button
        variant='outline'
        size='icon-sm'
        className='cookie-settings-trigger fixed right-3 bottom-3 z-40 shadow-sm'
        aria-label={t('Cookie settings')}
        title={t('Cookie settings')}
        onClick={() => setEditing(true)}
      >
        <SlidersHorizontal aria-hidden='true' />
      </Button>
    )
  }

  return (
    <section
      className='cookie-consent bg-card text-card-foreground fixed bottom-4 left-1/2 z-50 grid max-h-[calc(100svh-32px)] w-[calc(100%-32px)] max-w-[900px] -translate-x-1/2 gap-x-6 gap-y-3 overflow-y-auto rounded-md border p-4 shadow-lg sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto]'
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
          {choice && (
            <Button
              variant='ghost'
              size='icon-xs'
              aria-label={t('Close')}
              onClick={() => setEditing(false)}
            >
              <X aria-hidden='true' />
            </Button>
          )}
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
          onClick={() => choose('necessary')}
        >
          {t('Only necessary')}
        </Button>
        <Button
          variant='info'
          className='h-auto min-h-8 px-2 py-2 text-xs whitespace-normal'
          onClick={() => choose('analytics')}
        >
          {t('Allow analytics')}
        </Button>
      </div>
    </section>
  )
}
