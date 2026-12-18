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
import { useNavigate } from '@tanstack/react-router'
import { Crown, Ellipsis, Wallet, LogOut, Settings } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { SignOutDialog } from '@/components/sign-out-dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { MembershipBadge } from '@/features/subscriptions/components/membership-badge'
import { useMembership } from '@/features/subscriptions/hooks/use-membership'
import useDialogState from '@/hooks/use-dialog'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { useUserDisplay } from '@/hooks/use-user-display'
import {
  getUserAvatarFallback,
  getUserAvatarStyle,
  getUserAvatarUrl,
} from '@/lib/avatar'
import { ROLE } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

const avatarFallbackClassName = 'font-semibold'

export function ProfileDropdown(props: { showDetails?: boolean } = {}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useDialogState()
  const user = useAuthStore((state) => state.auth.user)
  const { displayName, roleLabel } = useUserDisplay(user)
  const isSuperAdmin = user?.role === ROLE.SUPER_ADMIN
  const isWalletVisible = useIsSidebarModuleVisible('/wallet')
  const isSecurityVisible = useIsSidebarModuleVisible('/security')
  const isProfileVisible = useIsSidebarModuleVisible('/profile')
  const avatarName = user?.username || displayName
  const avatarFallback = getUserAvatarFallback(avatarName)
  const avatarFallbackStyle = useMemo(
    () => getUserAvatarStyle(avatarName),
    [avatarName]
  )
  const avatarUrl = getUserAvatarUrl(user?.id)
  const { active: isProMember } = useMembership(user?.group)

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          render={
            <Button
              variant='ghost'
              className={
                props.showDetails
                  ? 'navigation-account relative h-12 w-full justify-start gap-3 px-2'
                  : 'relative size-8 p-0'
              }
              aria-label={displayName}
            />
          }
        >
          <span
            className={cn(
              'relative inline-flex rounded-full',
              isProMember && 'bg-creative/40 p-[1.5px]'
            )}
          >
            <Avatar className='ring-background size-6 rounded-full ring-1'>
              {avatarUrl && <AvatarImage alt='' src={avatarUrl} />}
              <AvatarFallback
                className={`${avatarFallbackClassName} text-[11px]`}
                style={avatarFallbackStyle}
              >
                {avatarFallback}
              </AvatarFallback>
            </Avatar>
            {isProMember ? (
              <span className='ring-background bg-creative-solid absolute -top-1.5 -right-1.5 grid size-4 place-items-center rounded-full text-white ring-1'>
                <Crown aria-hidden className='size-3' strokeWidth={2.5} />
              </span>
            ) : null}
          </span>
          {props.showDetails && (
            <span className='navigation-account-copy min-w-0 flex-1 text-start'>
              <span className='block truncate text-xs font-bold'>
                {user?.email || displayName}
              </span>
              <span className='text-muted-foreground block truncate text-[11px]'>
                {roleLabel}
              </span>
            </span>
          )}
          {props.showDetails && (
            <Ellipsis
              aria-hidden='true'
              className='navigation-account-more size-4 shrink-0'
            />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' sideOffset={8} className='w-56'>
          <div className='flex items-center gap-2 px-1.5 py-1.5'>
            <span
              className={cn(
                'relative inline-flex rounded-full',
                isProMember && 'bg-creative/40 p-[1.5px]'
              )}
            >
              <Avatar className='ring-background size-8 rounded-full ring-1'>
                {avatarUrl && <AvatarImage alt='' src={avatarUrl} />}
                <AvatarFallback
                  className={`${avatarFallbackClassName} text-xs`}
                  style={avatarFallbackStyle}
                >
                  {avatarFallback}
                </AvatarFallback>
              </Avatar>
              {isProMember ? (
                <span className='ring-background bg-creative-solid absolute -top-1.5 -right-1.5 grid size-4 place-items-center rounded-full text-white ring-1'>
                  <Crown aria-hidden className='size-3' strokeWidth={2.5} />
                </span>
              ) : null}
            </span>
            <div className='flex flex-1 flex-col gap-0.5 overflow-hidden'>
              <p className='text-foreground truncate text-sm font-medium'>
                {displayName}
              </p>
              <div className='flex flex-wrap items-center gap-1.5'>
                <span className='text-muted-foreground text-xs'>
                  {roleLabel}
                </span>
                {isProMember ? (
                  <MembershipBadge active />
                ) : (
                  user?.group && (
                    <>
                      <span className='text-muted-foreground text-xs'>
                        {'\u2022'}
                      </span>
                      <span className='text-muted-foreground truncate text-xs'>
                        {user.group}
                      </span>
                    </>
                  )
                )}
              </div>
            </div>
          </div>

          <DropdownMenuSeparator />

          {(isProfileVisible || isSecurityVisible) && (
            <DropdownMenuItem onClick={() => navigate({ to: '/profile' })}>
              <Settings className='size-4' />
              {t('Settings')}
            </DropdownMenuItem>
          )}

          {isWalletVisible && (
            <DropdownMenuItem
              variant='info'
              onClick={() => navigate({ to: '/wallet' })}
            >
              <Wallet className='size-4' />
              {t('Wallet')}
            </DropdownMenuItem>
          )}

          {isSuperAdmin && (
            <DropdownMenuItem
              onClick={() =>
                navigate({
                  to: '/system-settings/site/$section',
                  params: { section: 'system-info' },
                })
              }
            >
              <Settings className='size-4' />
              {t('System Settings')}
            </DropdownMenuItem>
          )}

          <DropdownMenuSeparator />

          <DropdownMenuItem variant='destructive' onClick={() => setOpen(true)}>
            <LogOut className='size-4' />
            {t('Sign out')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <SignOutDialog open={!!open} onOpenChange={setOpen} />
    </>
  )
}
