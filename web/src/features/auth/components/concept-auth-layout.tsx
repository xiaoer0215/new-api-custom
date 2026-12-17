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
import { House, ShieldCheck } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { LanguageSwitcher } from '@/components/language-switcher'
import { SiteLogo } from '@/components/layout/components/site-logo'
import { TelegramGroupButton } from '@/components/telegram-group-button'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'

import '@/styles/auth-concept.css'

import { AuthArtwork } from './auth-artwork'

type ConceptAuthLayoutProps = {
  children: ReactNode
  activeTab?: 'sign-in' | 'sign-up'
  title?: ReactNode
  description?: ReactNode
  showSignUpTab: boolean
}

export function ConceptAuthLayout(props: ConceptAuthLayoutProps) {
  const { t } = useTranslation()
  const config = useSystemConfig()
  const { status } = useStatus()
  const showArtwork = useMediaQuery('(min-width: 801px)')
  const [darkArtwork, setDarkArtwork] = useState(true)
  const logo = showArtwork
    ? (darkArtwork && config.logoDark) || config.defaultLogo
    : config.logo
  const customLogo = showArtwork
    ? config.hasCustomDefaultLogo || Boolean(darkArtwork && config.logoDark)
    : config.hasCustomLogo
  const isRegister = props.activeTab === 'sign-up'
  let heading = props.title
  if (props.activeTab) {
    heading = isRegister ? t('A fresh start.') : t('Welcome back.')
  }
  const currentSearch = new URLSearchParams(window.location.search)
  const retainedSearch = new URLSearchParams()
  for (const key of ['aff', 'redirect']) {
    const value = currentSearch.get(key)?.trim()
    if (value) retainedSearch.set(key, value)
  }
  const query = retainedSearch.toString()
  const switchHref =
    (isRegister ? '/sign-in' : '/sign-up') + (query ? '?' + query : '')
  const hasGroup = Boolean(
    status?.telegram_group_enabled && status.telegram_group_url
  )

  return (
    <div className='auth-concept' data-register={isRegister}>
      <header className='auth-topbar'>
        <Link
          to='/'
          className='auth-brand'
          data-dark-artwork={showArtwork && darkArtwork}
          aria-label={config.systemName}
        >
          <span
            className={customLogo ? 'auth-logo auth-logo-custom' : 'auth-logo'}
          >
            <SiteLogo
              src={logo}
              alt={t('Logo')}
              custom={customLogo}
              className='size-full'
            />
          </span>
          {!customLogo && <span>{config.systemName}</span>}
        </Link>
        <div className='auth-top-right'>
          <Link to='/' className='auth-back'>
            <House aria-hidden='true' />
            <span>{t('Home')}</span>
          </Link>
          {hasGroup && <TelegramGroupButton className='auth-support' />}
          <div className='auth-language'>
            <LanguageSwitcher compact />
          </div>
        </div>
      </header>
      <main className='auth-stage'>
        <AuthArtwork
          configuration={status?.auth_artwork_config}
          onBackdropChange={showArtwork ? setDarkArtwork : undefined}
        />
        <div className='auth-group'>
          <section className='auth-card' aria-labelledby='auth-heading'>
            <h1 id='auth-heading'>{heading}</h1>
            {!props.activeTab && props.description && (
              <p className='auth-description'>{props.description}</p>
            )}
            {props.activeTab && (isRegister || props.showSignUpTab) && (
              <p className='auth-switch'>
                <span>
                  {isRegister
                    ? t('Already have an account?')
                    : t('New to {{name}}?', { name: config.systemName })}
                </span>
                <Link to={switchHref as never}>
                  {isRegister ? t('Sign in') : t('Create an account')}
                </Link>
              </p>
            )}
            <div className='auth-content'>{props.children}</div>
          </section>
          <div className='auth-under-card'>
            <ShieldCheck aria-hidden='true' />
            <span>{t('Your ideas start here.')}</span>
          </div>
        </div>
      </main>
      <footer className='auth-footer'>
        <span>
          © {new Date().getFullYear()} {config.systemName}
        </span>
        <nav aria-label={t('Information')}>
          {status?.privacy_policy_enabled && (
            <Link
              to='/privacy-policy'
              target='_blank'
              rel='noopener noreferrer'
            >
              {t('Privacy')}
            </Link>
          )}
          {status?.user_agreement_enabled && (
            <Link
              to='/user-agreement'
              target='_blank'
              rel='noopener noreferrer'
            >
              {t('Terms')}
            </Link>
          )}
        </nav>
      </footer>
    </div>
  )
}
