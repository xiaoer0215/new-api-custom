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
import { ChevronDown, Moon, Sun } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { useSiteTheme } from '@/context/site-theme-provider'
import { useThemeCustomization } from '@/context/theme-customization-provider'
import { useTheme } from '@/context/theme-provider'
import { ROLE } from '@/lib/roles'
import { THEME_PRESETS, type ThemePreset } from '@/lib/theme-customization'
import { useAuthStore } from '@/stores/auth-store'

export function ThemeSwitch(
  props: {
    onOpenSettings?: () => void
    onPreviewPreset?: (preset: ThemePreset) => void
  } = {}
) {
  const { t } = useTranslation()
  const { resolvedTheme, setTheme } = useTheme()
  const { customization, setPreset, customAccent } = useThemeCustomization()
  const { saved } = useSiteTheme()
  const role = useAuthStore((state) => state.auth.user?.role ?? 0)
  const canChangePreset = saved
    ? role >= ROLE.SUPER_ADMIN && Boolean(props.onPreviewPreset)
    : role >= ROLE.ADMIN
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  useEffect(() => {
    document
      .querySelector("meta[name='theme-color']")
      ?.setAttribute(
        'content',
        resolvedTheme === 'dark' ? '#191e25' : '#fafbfc'
      )
  }, [resolvedTheme])

  return (
    <div className='flex shrink-0 items-center'>
      <Button
        variant='ghost'
        size='icon'
        className='size-8'
        aria-label={t('Toggle theme')}
        title={
          props.onOpenSettings
            ? t('Double-click for layout settings')
            : t('Toggle theme')
        }
        onClick={(event) => {
          if (event.detail > 1) return
          if (timer.current) clearTimeout(timer.current)
          const toggle = () =>
            setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
          if (!props.onOpenSettings || event.detail === 0) toggle()
          else timer.current = setTimeout(toggle, 300)
        }}
        onDoubleClick={
          props.onOpenSettings
            ? () => {
                if (timer.current) clearTimeout(timer.current)
                props.onOpenSettings?.()
              }
            : undefined
        }
      >
        {resolvedTheme === 'dark' ? (
          <Moon aria-hidden='true' className='size-[18px]' />
        ) : (
          <Sun aria-hidden='true' className='size-[18px]' />
        )}
      </Button>
      {canChangePreset && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={
              <Button
                variant='ghost'
                size='icon'
                className='h-8 w-5'
                aria-label={t('Color preset')}
              />
            }
          >
            <ChevronDown aria-hidden='true' className='size-3' />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align='end'
            className='max-h-[70dvh] overflow-y-auto'
          >
            <DropdownMenuRadioGroup
              value={customization.preset}
              onValueChange={(value) => {
                const preset = THEME_PRESETS.find((item) => item.value === value)
                if (!preset) return
                if (props.onPreviewPreset) {
                  props.onPreviewPreset(preset.value)
                  return
                }
                setPreset(preset.value)
                if (preset.value === 'custom') props.onOpenSettings?.()
              }}
            >
              {THEME_PRESETS.map((preset) => (
                <DropdownMenuRadioItem key={preset.value} value={preset.value} closeOnClick>
                <span
                  aria-hidden='true'
                  className='size-3 rounded-xs border'
                  style={{
                    background:
                      preset.value === 'custom'
                        ? customAccent
                        : preset.swatches[0],
                  }}
                />
                {t(`preset.${preset.value}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setTheme('system')}>
              {t('System')}
            </DropdownMenuItem>
            {props.onOpenSettings && (
              <DropdownMenuItem onClick={props.onOpenSettings}>
                {t('Theme Settings')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
