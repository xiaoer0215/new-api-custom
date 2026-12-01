/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { LanguageSwitcher } from '@/components/language-switcher'
import { SiteLogo } from '@/components/layout/components/site-logo'
import { TelegramGroupButton } from '@/components/telegram-group-button'
import { Skeleton } from '@/components/ui/skeleton'
import { useSystemConfig } from '@/hooks/use-system-config'
import { cn } from '@/lib/utils'

import { ConceptAuthLayout } from './components/concept-auth-layout'

type AuthLayoutProps = {
  children: React.ReactNode
  title?: React.ReactNode
  description?: React.ReactNode
  activeTab?: 'sign-in' | 'sign-up'
  variant?: 'concept'
  showSignUpTab?: boolean
}

export function AuthLayout({
  children,
  title,
  description,
  activeTab,
  variant,
  showSignUpTab = true,
}: AuthLayoutProps) {
  const { t } = useTranslation()
  const { systemName, logo, hasCustomLogo, loading } = useSystemConfig()
  const showTabs = Boolean(activeTab && showSignUpTab)
  const affiliateSearch = (() => {
    const aff = new URLSearchParams(window.location.search).get('aff')?.trim()
    return aff ? `?aff=${encodeURIComponent(aff)}` : ''
  })()

  if (activeTab || variant === 'concept') {
    return (
      <ConceptAuthLayout
        activeTab={activeTab}
        showSignUpTab={showSignUpTab}
        title={title}
        description={description}
      >
        {children}
      </ConceptAuthLayout>
    )
  }

  return (
    <div className='bg-muted/40 relative min-h-svh overflow-x-hidden'>
      <header className='absolute inset-x-0 top-0 z-10 flex h-[76px] items-center justify-between px-3 sm:h-[92px] sm:px-7'>
        <Link
          to='/'
          className='bg-background/90 flex min-w-0 items-center gap-2.5 rounded-md border px-2.5 py-2 shadow-sm transition-opacity hover:opacity-80 sm:pe-4'
        >
          <div
            className={cn(
              'relative shrink-0',
              hasCustomLogo ? 'h-10 w-28 sm:w-40' : 'size-9'
            )}
          >
            {loading ? (
              <Skeleton className='absolute inset-0 rounded-md' />
            ) : (
              <SiteLogo
                src={logo}
                alt={t('Logo')}
                custom={hasCustomLogo}
                className='size-full'
              />
            )}
          </div>
          {!hasCustomLogo &&
            (loading ? (
              <Skeleton className='h-5 w-20' />
            ) : (
              <span className='max-w-36 truncate text-sm font-bold sm:max-w-56'>
                {systemName}
              </span>
            ))}
        </Link>

        <div className='flex items-center gap-2'>
          <TelegramGroupButton className='size-8 justify-center px-0 sm:w-auto sm:justify-start sm:px-3 [&>span]:sr-only sm:[&>span]:not-sr-only' />
          <LanguageSwitcher />
        </div>
      </header>

      <main className='flex min-h-svh items-center justify-center px-3 py-[88px] sm:px-6 sm:py-[108px]'>
        <section className='bg-card text-card-foreground w-full max-w-[430px] rounded-lg border p-[22px] shadow-xl sm:p-[34px]'>
          <div className='mb-5 space-y-1.5'>
            <h1 className='text-[30px] leading-tight font-bold tracking-normal'>
              {title}
            </h1>
            {description ? (
              <p className='text-muted-foreground text-sm leading-6'>
                {description}
              </p>
            ) : null}
          </div>

          {showTabs ? (
            <nav
              className={cn(
                'bg-muted mb-7 grid rounded-md border p-1',
                showSignUpTab ? 'grid-cols-2' : 'grid-cols-1'
              )}
              aria-label={t('Login')}
            >
              <Link
                to={`/sign-in${affiliateSearch}` as never}
                className={cn(
                  'rounded-[5px] px-3 py-2.5 text-center text-sm font-semibold transition-colors',
                  activeTab === 'sign-in'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('Sign in')}
              </Link>
              {showSignUpTab ? (
                <Link
                  to={`/sign-up${affiliateSearch}` as never}
                  className={cn(
                    'rounded-[5px] px-3 py-2.5 text-center text-sm font-semibold transition-colors',
                    activeTab === 'sign-up'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t('Sign up')}
                </Link>
              ) : null}
            </nav>
          ) : null}

          <div className='w-full'>{children}</div>
        </section>
      </main>
    </div>
  )
}
