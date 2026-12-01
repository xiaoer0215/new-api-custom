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
import { Link, useLocation } from '@tanstack/react-router'
import { ChevronDown, Menu } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { localizedNavigationHref } from '@/i18n/language-routing'
import { cn } from '@/lib/utils'

import type { TopNavLink } from '../types'

type TopNavProps = {
  links: TopNavLink[]
  mobileLinks?: TopNavLink[]
  className?: string
  onLinkClick?: (event: MouseEvent<HTMLAnchorElement>, link: TopNavLink) => void
}

export function TopNav(props: TopNavProps) {
  const { t } = useTranslation()
  const pathname = useLocation({ select: (location) => location.pathname })
  const [open, setOpen] = useState(false)
  const menuLinks = props.mobileLinks ?? props.links
  const current = menuLinks.find(
    (link) =>
      !link.external &&
      (pathname === link.href ||
        (link.href !== '/' && pathname.startsWith(`${link.href}/`)))
  )
  const label = current?.title ?? t('Quick links')
  if (props.links.length === 0 && menuLinks.length === 0) return null

  return (
    <div className={cn('site-navigation', props.className)}>
      <div className='site-navigation-mobile'>
        <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
          <DropdownMenuTrigger
            render={
              <Button
                variant='outline'
                className='site-navigation-trigger'
                aria-label={t('Toggle navigation menu')}
              />
            }
          >
            <Menu aria-hidden='true' className='size-4 shrink-0' />
            <span className='truncate'>{t(label)}</span>
            <ChevronDown aria-hidden='true' className='size-3 shrink-0' />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align='start'
            sideOffset={8}
            className='site-navigation-dropdown w-56'
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t('Quick links')}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {menuLinks.map((link) => (
                <DropdownMenuItem
                  key={link.href}
                  disabled={link.disabled}
                  className='min-h-10 gap-3 rounded-md text-sm font-semibold'
                  render={
                    link.external ? (
                      <a
                        href={localizedNavigationHref(link.href)}
                        target='_blank'
                        rel='noopener noreferrer'
                        onClick={(event) => {
                          props.onLinkClick?.(event, link)
                          setOpen(false)
                        }}
                      />
                    ) : (
                      <Link
                        to={link.href}
                        onClick={(event) => {
                          props.onLinkClick?.(event, link)
                          setOpen(false)
                        }}
                      />
                    )
                  }
                >
                  <span className='min-w-0 flex-1 break-words'>
                    {t(link.title)}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <nav className='site-navigation-desktop' aria-label={t('Quick links')}>
        {props.links.map((link) => {
          const active =
            !link.external &&
            (pathname === link.href ||
              (link.href !== '/' && pathname.startsWith(`${link.href}/`)))
          const content = (
            <>
              <span>{t(link.title)}</span>
            </>
          )
          const className = cn(
            'site-navigation-link',
            link.disabled && 'pointer-events-none opacity-50'
          )
          if (link.external) {
            return (
              <a
                key={link.href}
                href={localizedNavigationHref(link.href)}
                target='_blank'
                rel='noopener noreferrer'
                className={className}
                aria-disabled={link.disabled}
                tabIndex={link.disabled ? -1 : undefined}
                onClick={(event) => props.onLinkClick?.(event, link)}
              >
                {content}
              </a>
            )
          }
          return (
            <Link
              key={link.href}
              to={link.href}
              disabled={link.disabled}
              className={className}
              aria-current={active ? 'page' : undefined}
              onClick={(event) => props.onLinkClick?.(event, link)}
            >
              {content}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
