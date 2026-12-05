import { Bot, Settings2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  getUserAvatarFallback,
  getUserAvatarStyle,
  getUserAvatarUrl,
} from '@/lib/avatar'

import type { MessageRole } from '../../types'

type Props = { role: MessageRole; userId?: number; username?: string }

export function PlaygroundMessageAvatar({ role, userId, username }: Props) {
  const { t } = useTranslation()
  if (role === 'user') {
    const name = username || t('User')
    return (
      <Avatar role='img' aria-label={name}>
        <AvatarImage src={getUserAvatarUrl(userId)} alt='' />
        <AvatarFallback style={getUserAvatarStyle(name)}>
          {getUserAvatarFallback(name)}
        </AvatarFallback>
      </Avatar>
    )
  }

  const isSystem = role === 'system'
  const Icon = isSystem ? Settings2 : Bot
  return (
    <Avatar role='img' aria-label={isSystem ? t('System') : t('Model')}>
      <AvatarFallback>
        <Icon aria-hidden className='size-4' />
      </AvatarFallback>
    </Avatar>
  )
}
