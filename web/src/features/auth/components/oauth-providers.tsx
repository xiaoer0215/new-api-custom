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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SiDiscord, SiGithub } from 'react-icons/si'

import {
  IconDiscord,
  IconGoogle,
  IconGithub,
  IconLinuxDo,
  IconTelegram,
  IconWeChat,
} from '@/assets/brand-icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { useOAuthLogin } from '../hooks/use-oauth-login'
import type { SystemStatus } from '../types'

type OAuthProvidersProps = {
  status: SystemStatus | null
  disabled?: boolean
  className?: string
  onWeChatLogin?: () => void
  isWeChatLoading?: boolean
  redirectTo?: string
  appearance?: 'default' | 'concept'
  showDivider?: boolean
  additionalProviders?: OAuthProviderButton[]
}

export type OAuthProviderButton = {
  key: string
  name?: string
  label: string
  onClick: () => void
  icon?: ReactNode
  disabled?: boolean
}

export function OAuthProviders({
  status,
  disabled = false,
  className,
  onWeChatLogin,
  isWeChatLoading = false,
  redirectTo,
  additionalProviders = [],
  appearance = 'default',
  showDivider = false,
}: OAuthProvidersProps) {
  const { t } = useTranslation()
  const {
    isLoading,
    githubButtonText,
    githubButtonDisabled,
    handleGitHubLogin,
    handleGoogleLogin,
    handleDiscordLogin,
    handleOIDCLogin,
    handleLinuxDOLogin,
    handleTelegramLogin,
    handleCustomOAuthLogin,
  } = useOAuthLogin(status, redirectTo)

  const providerButtons: OAuthProviderButton[] = [...additionalProviders]

  if (status?.wechat_login && onWeChatLogin) {
    providerButtons.push({
      key: 'wechat',
      name: t('WeChat'),
      label: t('Continue with WeChat'),
      onClick: onWeChatLogin,
      icon: <IconWeChat className='size-10 text-[#07c160]' />,
      disabled: isWeChatLoading,
    })
  }

  if (status?.github_oauth) {
    providerButtons.push({
      key: 'github',
      name: 'GitHub',
      label: githubButtonText || t('Continue with GitHub'),
      onClick: handleGitHubLogin,
      icon:
        appearance === 'concept' ? (
          <SiGithub className='size-10 text-[#24292f]' aria-hidden='true' />
        ) : (
          <IconGithub className='size-10 text-[#24292f]' />
        ),
      disabled: githubButtonDisabled,
    })
  }

  if (status?.google_oauth) {
    providerButtons.push({
      key: 'google',
      name: 'Google',
      label: t('Continue with {{name}}', { name: 'Google' }),
      onClick: handleGoogleLogin,
      icon: <IconGoogle className='size-10' />,
    })
  }

  if (status?.discord_oauth) {
    providerButtons.push({
      key: 'discord',
      name: 'Discord',
      label: t('Continue with Discord'),
      onClick: handleDiscordLogin,
      icon:
        appearance === 'concept' ? (
          <SiDiscord className='size-10 text-[#5865f2]' aria-hidden='true' />
        ) : (
          <IconDiscord className='size-10 text-[#5865f2]' />
        ),
    })
  }

  if (status?.oidc_enabled) {
    const oidcDisplayName = status.oidc_display_name?.trim() || 'OIDC'
    providerButtons.push({
      key: 'oidc',
      name: oidcDisplayName,
      label: t('Continue with {{name}}', {
        name: oidcDisplayName,
      }),
      onClick: handleOIDCLogin,
    })
  }

  if (status?.linuxdo_oauth) {
    providerButtons.push({
      key: 'linuxdo',
      name: 'LinuxDO',
      label: t('Continue with LinuxDO'),
      onClick: handleLinuxDOLogin,
      icon: <IconLinuxDo className='size-10' />,
    })
  }

  if (status?.telegram_oauth) {
    providerButtons.push({
      key: 'telegram',
      name: 'Telegram',
      label: t('Continue with Telegram'),
      onClick: handleTelegramLogin,
      icon: <IconTelegram className='size-10 text-[#2aabee]' />,
    })
  }

  // Custom OAuth providers
  const customProviders = status?.custom_oauth_providers
  if (customProviders && customProviders.length > 0) {
    for (const provider of customProviders) {
      providerButtons.push({
        key: `custom-${provider.slug}`,
        name: provider.name,
        label: t('Continue with {{name}}', { name: provider.name }),
        onClick: () => handleCustomOAuthLogin(provider),
      })
    }
  }

  if (providerButtons.length === 0) return null

  if (appearance === 'concept') {
    const order = [
      'google',
      'github',
      'discord',
      'linuxdo',
      'telegram',
      'wechat',
      'oidc',
    ]
    providerButtons.sort((a, b) => {
      const aIndex = order.indexOf(a.key)
      const bIndex = order.indexOf(b.key)
      return (
        (aIndex < 0 ? order.length : aIndex) -
        (bIndex < 0 ? order.length : bIndex)
      )
    })
  }

  return (
    <div
      className={cn(
        appearance === 'concept' && 'auth-oauth-section',
        className
      )}
    >
      {appearance === 'concept' && showDivider && (
        <div className='auth-social-divider'>{t('or sign in with')}</div>
      )}
      <div
        className={
          appearance === 'concept'
            ? 'auth-oauth-list'
            : 'flex flex-wrap justify-center gap-4 py-0.5'
        }
      >
        {providerButtons.map(
          ({ key, name, label, onClick, icon, disabled: extraDisabled }) => (
            <Button
              key={key}
              variant='outline'
              type='button'
              disabled={disabled || isLoading || extraDisabled}
              onClick={onClick}
              title={label}
              aria-label={label}
              className={
                appearance === 'concept'
                  ? 'auth-oauth-button'
                  : 'size-13 min-h-13 min-w-13 rounded-full border-0 bg-transparent p-0 shadow-none hover:-translate-y-0.5 hover:scale-105 hover:bg-transparent'
              }
            >
              {icon ?? (
                <span
                  className='bg-muted flex size-8 items-center justify-center rounded-full text-xs font-bold'
                  aria-hidden='true'
                >
                  {(name || label).slice(0, 2).toUpperCase()}
                </span>
              )}
              <span
                className={appearance === 'concept' ? undefined : 'sr-only'}
              >
                {appearance === 'concept' ? name || label : label}
              </span>
            </Button>
          )
        )}
      </div>
    </div>
  )
}
