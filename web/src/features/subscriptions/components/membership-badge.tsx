/*
Copyright (C) 2023-2026 QuantumNous
*/
import { Crown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SiteLogo } from '@/components/layout/components/site-logo'
import { Badge } from '@/components/ui/badge'
import { useSystemConfig } from '@/hooks/use-system-config'
import { cn } from '@/lib/utils'

type MembershipMarkerSize = 'badge' | 'avatar' | 'profile'
const markerSizes: Record<MembershipMarkerSize, { box: string; logo: string }> =
  {
    badge: { box: 'size-4', logo: 'size-3' },
    avatar: { box: 'size-4', logo: 'size-3' },
    profile: { box: 'size-5', logo: 'size-4' },
  }

export function MembershipMarker(props: {
  active: boolean
  size?: MembershipMarkerSize
}) {
  const system = useSystemConfig()
  const dimensions = markerSizes[props.size ?? 'badge']

  return (
    <span
      aria-hidden='true'
      className={cn(
        'grid shrink-0 place-items-center rounded-md',
        dimensions.box,
        props.active
          ? 'bg-creative-solid text-white'
          : 'overflow-hidden rounded-[4px] border border-sky-300 bg-white p-0.5 shadow-sm dark:border-sky-600 dark:bg-slate-950'
      )}
    >
      {props.active ? (
        <Crown className='size-3' strokeWidth={2.5} />
      ) : (
        <SiteLogo
          src={system.favicon || system.logo}
          alt=''
          custom={false}
          className={cn('object-contain', dimensions.logo)}
        />
      )}
    </span>
  )
}

export function MembershipBadge({ active }: { active: boolean }) {
  const { t } = useTranslation()
  return (
    <Badge
      variant={active ? 'violet' : 'outline'}
      className={
        active
          ? 'rounded-md px-2 py-0.5 text-xs'
          : 'rounded-md border-sky-200 bg-sky-50 px-2 py-0.5 text-xs text-sky-700 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-300'
      }
    >
      <MembershipMarker active={active} />
      {active ? t('PRO Member') : t('Standard Account')}
    </Badge>
  )
}
