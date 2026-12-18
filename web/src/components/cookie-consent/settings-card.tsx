import { ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Switch } from '@/components/ui/switch'
import { TitledCard } from '@/components/ui/titled-card'

import { saveCookieChoice, useCookieChoice } from './consent'

export function CookieSettingsCard() {
  const { t } = useTranslation()
  const choice = useCookieChoice()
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
      <label className='flex min-h-10 cursor-pointer items-center justify-between gap-4 border-t pt-3 text-sm font-medium'>
        {t('Allow analytics')}
        <Switch
          checked={choice === 'analytics'}
          onCheckedChange={(checked) =>
            saveCookieChoice(checked ? 'analytics' : 'necessary')
          }
        />
      </label>
    </TitledCard>
  )
}
