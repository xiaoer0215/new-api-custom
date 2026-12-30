import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Info, Settings2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getBotProtectionSettings } from '@/features/system-settings/auth/bot-protection-config'
import { LoginFloodStats } from '@/features/system-settings/auth/login-flood-settings'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

export function LegacyLoginOverview({
  canViewSettings,
}: {
  canViewSettings: boolean
}) {
  const { t } = useTranslation()
  const userId = useAuthStore((s) => s.auth.user?.id)
  const query = useQuery({
    queryKey: ['ip-risk-legacy-login', userId],
    queryFn: getBotProtectionSettings,
    enabled: canViewSettings,
    retry: false,
    gcTime: 0,
    refetchInterval: 15000,
  })

  return (
    <div className='space-y-4'>
      <div
        role='status'
        className='bg-muted/50 flex items-start gap-2 rounded-lg border p-4'
      >
        <Info aria-hidden className='mt-0.5 size-4 shrink-0' />
        {t('Update the server to manage IP rules, bans and risk events.')}
      </div>
      {canViewSettings && (
        <section className='bg-card rounded-lg border p-4'>
          <div className='mb-2 flex flex-wrap items-center justify-between gap-3'>
            <h2 className='font-semibold'>{t('Login activity by domain')}</h2>
            <Button
              variant='outline'
              size='sm'
              render={
                <Link
                  to='/system-settings/auth/$section'
                  params={{ section: 'bot-protection' }}
                />
              }
            >
              <Settings2 />
              {t('Manage login protection')}
            </Button>
          </div>
          {query.isPending && <Skeleton className='h-20' />}
          {query.isError && (
            <p role='alert' className='text-destructive'>
              {getServerErrorMessage(query.error)}
            </p>
          )}
          {query.data &&
            (query.data.floodSupported &&
            query.data.policy.login_flood_enabled &&
            query.data.policy.login_flood_stats_enabled ? (
              <LoginFloodStats settings={query.data} />
            ) : (
              <p className='text-muted-foreground py-4'>
                {t('Domain statistics are disabled.')}
              </p>
            ))}
        </section>
      )}
    </div>
  )
}
