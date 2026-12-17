import { Bot, Settings2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  getUserAvatarFallback,
  getUserAvatarStyle,
  getUserAvatarUrl,
} from '@/lib/avatar'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'

import type { MessageRole } from '../../types'

type Props = {
  role: MessageRole
  model?: string
  userId?: number
  username?: string
}

export function PlaygroundMessageAvatar({
  role,
  model,
  userId,
  username,
}: Props) {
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
  const provider = !isSystem && model ? resolveModelProvider(model) : null
  const Icon = isSystem ? Settings2 : Bot
  return (
    <Avatar
      role='img'
      aria-label={isSystem ? t('System') : model || t('Model')}
      title={isSystem ? undefined : model}
    >
      <AvatarFallback>
        {provider?.icon ? (
          getLobeIcon(provider.icon, 18)
        ) : (
          <Icon aria-hidden className='size-4' />
        )}
      </AvatarFallback>
    </Avatar>
  )
}
