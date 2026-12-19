/*
Copyright (C) 2023-2026 QuantumNous
*/
import { Crown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

type MembershipMarkerSize = 'badge' | 'avatar' | 'profile'
const markerSizes: Record<MembershipMarkerSize, { box: string }> = {
  badge: { box: 'size-4' },
  avatar: { box: 'size-4' },
  profile: { box: 'size-5' },
}

export function MembershipMarker(props: { size?: MembershipMarkerSize }) {
  const dimensions = markerSizes[props.size ?? 'badge']

  return (
    <span
      aria-hidden='true'
      className={cn(
        'grid shrink-0 place-items-center rounded-full',
        dimensions.box,
        'bg-creative-solid text-white'
      )}
    >
      <Crown className='size-3' strokeWidth={2.5} />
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
      {active && <MembershipMarker />}
      {active ? t('PRO Member') : t('Standard Account')}
    </Badge>
  )
}
