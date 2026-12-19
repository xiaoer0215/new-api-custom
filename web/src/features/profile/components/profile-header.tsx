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
import { Activity, BarChart3, WalletCards } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Card, CardContent } from '@/components/ui/card'
import { IconBadge, type IconBadgeTone } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  MembershipBadge,
  MembershipMarker,
} from '@/features/subscriptions/components/membership-badge'
import { useMembership } from '@/features/subscriptions/hooks/use-membership'
import {
  getUserAvatarFallback,
  getUserAvatarStyle,
  getUserAvatarUrl,
} from '@/lib/avatar'
import { formatCompactNumber, formatQuota } from '@/lib/format'
import { getRoleLabel, ROLE } from '@/lib/roles'

import { getDisplayName } from '../lib'
import type { UserProfile } from '../types'

// ============================================================================
// Profile Header Component
// ============================================================================

interface ProfileHeaderProps {
  profile: UserProfile | null
  loading: boolean
}

export function ProfileHeader({ profile, loading }: ProfileHeaderProps) {
  const { t } = useTranslation()
  const { active: isProMember } = useMembership(profile?.group)

  if (loading) {
    return (
      <Card
        data-card-hover='false'
        className='grid min-w-0 items-center gap-0 overflow-hidden py-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]'
      >
        <CardContent className='min-w-0 p-4 sm:p-5'>
          <div className='flex items-center gap-3 sm:gap-4'>
            <Skeleton className='size-12 shrink-0 rounded-full' />
            <div className='min-w-0 flex-1 space-y-2'>
              <div className='flex flex-wrap items-center gap-2'>
                <Skeleton className='h-8 w-48' />
                <Skeleton className='h-5 w-16' />
              </div>
              <Skeleton className='h-4 w-56 max-w-full' />
            </div>
          </div>
        </CardContent>
        <div className='min-w-0 border-t xl:border-s xl:border-t-0'>
          <div className='divide-border/60 grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0'>
            {['balance', 'usage', 'requests'].map((key) => (
              <div key={key} className='px-4 py-3.5 sm:px-5 sm:py-4'>
                <Skeleton className='h-3.5 w-20' />
                <Skeleton className='mt-2 h-7 w-28' />
                <Skeleton className='mt-1.5 h-3.5 w-24' />
              </div>
            ))}
          </div>
        </div>
      </Card>
    )
  }

  if (!profile) return null

  const displayName = getDisplayName(profile)
  const avatarName = profile.username || displayName
  const avatarFallback = getUserAvatarFallback(avatarName)
  const avatarFallbackStyle = getUserAvatarStyle(avatarName)
  const avatarUrl = getUserAvatarUrl(profile.id)
  const roleLabel = getRoleLabel(profile.role)
  const group = profile.group?.trim()
  const groupLabel =
    !group || group.toLowerCase() === 'default' ? t('Default group') : group
  const stats: {
    label: string
    value: string
    description: string
    icon: typeof WalletCards
    tone: IconBadgeTone
  }[] = [
    {
      label: t('Current Balance'),
      value: formatQuota(profile.quota),
      description: t('Remaining quota'),
      icon: WalletCards,
      tone: 'chart-1',
    },
    {
      label: t('Total Usage'),
      value: formatQuota(profile.used_quota),
      description: t('Total consumed quota'),
      icon: BarChart3,
      tone: 'chart-4',
    },
    {
      label: t('API Requests'),
      value: formatCompactNumber(profile.request_count),
      description: t('Total requests made'),
      icon: Activity,
      tone: 'chart-2',
    },
  ]

  return (
    <Card
      data-card-hover='false'
      className='grid min-w-0 items-center gap-0 overflow-hidden py-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]'
    >
      <CardContent className='min-w-0 p-4 sm:p-5'>
        <div className='flex min-w-0 items-center gap-3 text-left sm:gap-4'>
          <div
            className={`relative shrink-0 rounded-full p-0.5 ${isProMember ? 'bg-creative/40' : 'bg-sky-400 dark:bg-sky-600'}`}
          >
            <Avatar className='ring-background size-12 rounded-full text-sm ring-1 sm:text-base'>
              {avatarUrl && <AvatarImage alt='' src={avatarUrl} />}
              <AvatarFallback
                className='rounded-full font-semibold'
                style={avatarFallbackStyle}
              >
                {avatarFallback}
              </AvatarFallback>
            </Avatar>
            {isProMember && (
              <span className='border-background absolute -right-1 -bottom-1 rounded-full border-2'>
                <MembershipMarker size='profile' />
              </span>
            )}
          </div>

          <div className='min-w-0 flex-1'>
            <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
              <h1 className='truncate text-lg font-semibold tracking-tight sm:text-xl'>
                {displayName}
              </h1>
              <StatusBadge
                label={roleLabel}
                variant={profile.role >= ROLE.ADMIN ? 'info' : 'neutral'}
                copyable={false}
              />
            </div>

            <div className='text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs'>
              <span className='max-w-full min-w-0 truncate'>
                @{profile.username}
              </span>
              {profile.email && (
                <>
                  <span aria-hidden='true' className='text-muted-foreground/50'>
                    ·
                  </span>
                  <span className='max-w-full min-w-0 truncate'>
                    {profile.email}
                  </span>
                </>
              )}
              <MembershipBadge active={isProMember} />
              {!isProMember && (
                <>
                  <span aria-hidden='true' className='text-muted-foreground/50'>
                    ·
                  </span>
                  <span className='max-w-full min-w-0 truncate'>
                    {groupLabel}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </CardContent>
      <div className='min-w-0 border-t xl:border-s xl:border-t-0'>
        <div className='divide-border/60 grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0'>
          {stats.map((item) => (
            <div key={item.label} className='min-w-0 px-4 py-3 sm:px-5 sm:py-4'>
              <div className='flex items-center gap-2'>
                <IconBadge tone={item.tone} size='stat'>
                  <item.icon />
                </IconBadge>
                <div className='text-muted-foreground truncate text-xs font-medium'>
                  {item.label}
                </div>
              </div>

              <div
                className='text-foreground mt-1.5 truncate text-lg font-semibold tracking-tight tabular-nums sm:text-xl'
                title={item.value}
              >
                {item.value}
              </div>
              <div className='text-muted-foreground mt-1 hidden text-xs md:block xl:sr-only'>
                {item.description}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}
