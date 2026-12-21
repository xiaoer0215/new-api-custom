/*
Copyright (C) 2023-2026 QuantumNous
*/
import { Layers } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import type { Change, Group } from './quality'

export function GroupFilter({
  groups,
  scope,
  change,
}: {
  groups: Group[]
  scope?: string
  change: Change
}) {
  const { t } = useTranslation()
  if (!groups.length) return null
  const options = [{ key: '', name: t('All groups') }, ...groups]
  return (
    <div
      role='group'
      aria-label={t('Groups')}
      className={cn(
        'flex max-h-28 min-w-0 basis-full flex-wrap items-center gap-1.5 overflow-y-auto',
        groups.length > 2
          ? 'order-last border-t pt-2'
          : '@5xl:flex-1 @5xl:border-l @5xl:pl-3'
      )}
    >
      {options.map(({ key, name }) => {
        const active = (scope ?? '') === key
        return (
          <Button
            key={key}
            variant='ghost'
            size='sm'
            className={cn(
              'h-8 max-w-full gap-1.5 px-2 text-xs',
              active
                ? 'border-primary/25 bg-primary/10 text-primary'
                : 'text-foreground border-border'
            )}
            title={name || key}
            aria-pressed={active}
            onClick={() => change({ scope: key || undefined, q: undefined })}
          >
            {!key && <Layers aria-hidden />}
            <span className='min-w-0 truncate'>{name || key}</span>
          </Button>
        )
      })}
    </div>
  )
}
