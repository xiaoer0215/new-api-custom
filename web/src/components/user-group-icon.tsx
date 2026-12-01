import { useMemo } from 'react'

import {
  isInlineSvgMarkup,
  resolveUserGroupIconSrc,
  sanitizeInlineSvgMarkup,
} from '@/helpers/userGroupIcon'
import { cn } from '@/lib/utils'

type UserGroupIconProps = {
  value?: string
  alt?: string
  wrapperClassName?: string
  imgClassName?: string
  svgClassName?: string
}

export function UserGroupIcon({
  value,
  alt = 'group-icon',
  wrapperClassName = '',
  imgClassName = '',
  svgClassName = '',
}: UserGroupIconProps) {
  const trimmedValue = String(value || '').trim()
  const isInlineSvg = isInlineSvgMarkup(trimmedValue)
  const sanitizedSvg = useMemo(
    () => (isInlineSvg ? sanitizeInlineSvgMarkup(trimmedValue) : ''),
    [isInlineSvg, trimmedValue]
  )

  if (!trimmedValue) {
    return null
  }

  if (isInlineSvg) {
    return (
      <span className={wrapperClassName} aria-label={alt} role='img'>
        <span
          className={cn(svgClassName)}
          dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
        />
      </span>
    )
  }

  return (
    <span className={wrapperClassName}>
      <img
        src={resolveUserGroupIconSrc(trimmedValue)}
        alt={alt}
        className={imgClassName}
        referrerPolicy='no-referrer'
      />
    </span>
  )
}
