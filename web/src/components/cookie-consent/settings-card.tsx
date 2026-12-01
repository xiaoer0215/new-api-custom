import { ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { TitledCard } from '@/components/ui/titled-card'

import { COOKIE_SETTINGS_EVENT } from './consent'

export function CookieSettingsCard() {
  const { t } = useTranslation()
  return (
    <TitledCard
      title={t('Cookie settings')}
      icon={<ShieldCheck className='size-4' />}
      titleClassName='text-sm sm:text-base'
      disableHoverEffect
    >
      <p className='text-muted-foreground mb-4 text-sm leading-6'>
        {t(
          'Essential cookies keep sign-in and security working. Optional analytics help us understand site usage and only run with your permission.'
        )}
      </p>
      <Button
        variant='outline'
        onClick={() => window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT))}
      >
        <SlidersHorizontal aria-hidden='true' />
        {t('Cookie settings')}
      </Button>
    </TitledCard>
  )
}
