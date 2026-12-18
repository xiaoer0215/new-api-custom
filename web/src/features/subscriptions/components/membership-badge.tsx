/*
Copyright (C) 2023-2026 QuantumNous
*/
import { Crown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'

export function MembershipBadge({ active }: { active: boolean }) {
  const { t } = useTranslation()
  return (
    <Badge
      variant={active ? 'violet' : 'secondary'}
      className='rounded-md px-2 py-0.5 text-xs'
    >
      {active && <Crown className='size-3' aria-hidden />}
      {active ? t('PRO Member') : t('Standard User')}
    </Badge>
  )
}
