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
import { ChevronDown, Globe2 } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { parseUserSettings } from '@/features/profile/lib'
import { useStatus } from '@/hooks/use-status'
import {
  getHiddenInterfaceLanguageCodes,
  INTERFACE_LANGUAGE_OPTIONS,
  availableInterfaceLanguage,
  normalizeInterfaceLanguage,
} from '@/i18n/languages'
import { getDefaultUrlLanguage } from '@/i18n/localized-urls'
import { selectLanguagePreference } from '@/i18n/preference'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

export function LanguageSwitcher(props: { compact?: boolean } = {}) {
  const { i18n, t } = useTranslation()
  const auth = useAuthStore((s) => s.auth)
  const user = auth.user
  const { status } = useStatus()
  const currentLanguage = normalizeInterfaceLanguage(i18n.language)
  const handleChangeLanguage = useCallback(
    async (code: string) => {
      const nextCode = availableInterfaceLanguage(
        code,
        status as unknown as Record<string, unknown>,
        user?.id,
        getDefaultUrlLanguage(status as unknown as Record<string, unknown>)
      )
      if (nextCode === currentLanguage) return

      selectLanguagePreference(nextCode)
      await i18n.changeLanguage(nextCode)

      if (user) {
        const existingSetting =
          typeof user.setting === 'string'
            ? parseUserSettings(user.setting)
            : (user.setting ?? {})
        auth.setUser({
          ...user,
          language: nextCode,
          setting: JSON.stringify({
            ...existingSetting,
            language: nextCode,
          }),
        })
        try {
          await api.put('/api/user/self', { language: nextCode })
        } catch {
          // Best-effort persistence; don't block the UI on failure
        }
      }
    },
    [auth, currentLanguage, i18n, status, user]
  )

  const hiddenLanguages = useMemo(
    () =>
      getHiddenInterfaceLanguageCodes(
        status as unknown as Record<string, unknown>,
        user?.id
      ),
    [status, user?.id]
  )
  const options = useMemo(
    () =>
      INTERFACE_LANGUAGE_OPTIONS.filter((lang) => {
        return !hiddenLanguages.includes(lang.code)
      }),
    [hiddenLanguages]
  )
  const currentLabel =
    INTERFACE_LANGUAGE_OPTIONS.find((item) => item.code === currentLanguage)
      ?.label ?? t('Language')

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <Button
            variant='outline'
            aria-label={currentLabel}
            className={cn(
              'border-border/70 bg-background text-foreground hover:border-primary/30 hover:bg-primary/5 h-8 rounded-[5px] px-3 text-sm font-medium shadow-sm',
              props.compact && 'navigation-language-trigger'
            )}
          />
        }
      >
        {props.compact && (
          <Globe2 aria-hidden='true' className='size-4 shrink-0' />
        )}
        {!props.compact && <span>{currentLabel}</span>}
        {!props.compact && (
          <ChevronDown className='text-muted-foreground ml-0.5 size-3.5' />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        className={cn(
          'border-border/70 bg-popover/95 z-[9999] w-(--anchor-width) min-w-0 rounded-[6px] p-1 shadow-xl backdrop-blur',
          props.compact && 'min-w-40'
        )}
      >
        {options.map((lang) => (
          <DropdownMenuItem
            key={lang.code}
            onSelect={() => void handleChangeLanguage(lang.code)}
            className={cn(
              'rounded-[5px] px-2.5 py-2 text-sm transition-colors',
              currentLanguage === lang.code
                ? 'bg-primary/10 font-medium text-primary'
                : 'text-foreground hover:bg-muted'
            )}
          >
            <span>{lang.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
