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

import { ConsoleVersionPopover } from '@/features/system-update/console-version-popover'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { cn } from '@/lib/utils'

import { SiteLogo } from './site-logo'

type SystemBrandProps = {
  defaultName?: string
  defaultVersion?: string
  /**
   * Visual layout:
   * - 'sidebar': stacked card style (used inside the sidebar header).
   * - 'inline': compact horizontal pill (used inside the top app bar).
   */
  variant?: 'sidebar' | 'inline'
  collapsed?: boolean
}

/**
 * System brand component
 * Displays current system logo + name.
 * - inline: compact pill in the top app bar; clicking navigates to home (/)
 * - sidebar: stacked card in the sidebar header (display only)
 */
export function SystemBrand(props: SystemBrandProps) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const { logo, favicon, hasCustomLogo } = useSystemConfig()

  const variant = props.variant ?? 'sidebar'
  const name = status?.system_name || props.defaultName || 'New API'
  const statusVersion = status?.version
  const version =
    typeof statusVersion === 'string' && statusVersion.trim()
      ? statusVersion.trim()
      : props.defaultVersion?.trim() || ''
  const inlineLogoClass =
    props.collapsed || !hasCustomLogo
      ? cn('size-8', !props.collapsed && 'md:size-9')
      : 'h-9 max-w-36'

  if (variant === 'inline') {
    return (
      <div className='inline-flex min-w-0 max-w-full items-center gap-3'>
        <Link
          to='/'
          aria-label={t('Go to home')}
          className={cn(
            'text-foreground inline-flex h-10 min-w-0 items-center gap-1 rounded-md px-0 text-sm font-medium transition-colors outline-none select-none',
            'hover:bg-transparent focus-visible:ring-ring/40 focus-visible:ring-2'
          )}
        >
          <div
            className={cn(
              'flex w-fit max-w-full shrink-0 items-center justify-start',
              inlineLogoClass
            )}
          >
            <SiteLogo
              src={props.collapsed ? favicon : logo}
              alt={t('Logo')}
              custom={props.collapsed ? false : hasCustomLogo}
              className={cn(
                'h-full max-w-full',
                hasCustomLogo && !props.collapsed ? 'w-auto' : 'w-full'
              )}
            />
          </div>
          {!hasCustomLogo && !props.collapsed && (
            <span className='max-w-[12rem] truncate text-[16px] leading-tight font-semibold md:text-[18px]'>
              {name}
            </span>
          )}
        </Link>
        {!props.collapsed && version && (
          <ConsoleVersionPopover version={version} />
        )}
      </div>
    )
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size='lg'
          className='hover:text-sidebar-foreground active:text-sidebar-foreground cursor-default py-1 hover:bg-transparent active:bg-transparent'
          render={<div />}
        >
          <div
            className={cn(
              'flex shrink-0 items-center justify-center',
              hasCustomLogo
                ? 'h-10 w-40 max-w-full group-data-[collapsible=icon]:size-8'
                : 'size-8'
            )}
          >
            <SiteLogo
              src={logo}
              alt={t('Logo')}
              custom={hasCustomLogo}
              className='size-full'
            />
          </div>
          {!hasCustomLogo && (
            <div className='grid flex-1 text-start text-sm leading-tight group-data-[collapsible=icon]:hidden'>
              <span className='truncate font-semibold'>{name}</span>
            </div>
          )}
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
