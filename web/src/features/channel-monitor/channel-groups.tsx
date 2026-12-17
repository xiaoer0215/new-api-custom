import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

export function ChannelGroups({
  group,
  compact = false,
}: {
  group: string
  compact?: boolean
}) {
  const { t } = useTranslation()
  const groups = [
    ...new Set(
      (group || '')
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
    ),
  ]
  if (!groups.length) {
    return <span className='text-muted-foreground text-xs'>–</span>
  }
  const list = (
    <ul
      data-table-text='secondary'
      className='text-muted-foreground m-0 flex min-w-0 list-none flex-wrap items-start gap-1 p-0 text-left text-xs'
    >
      {groups.map((name) => (
        <li
          key={name}
          className='bg-muted max-w-full rounded-sm px-1.5 py-0.5 leading-tight [overflow-wrap:anywhere] whitespace-normal'
        >
          {name}
        </li>
      ))}
    </ul>
  )
  if (!compact) return list
  if (groups.length === 1) {
    return (
      <Badge
        className='max-w-full min-w-0 px-1.5 font-normal'
        title={groups[0]}
      >
        <span className='truncate'>{groups[0]}</span>
      </Badge>
    )
  }
  return (
    <Popover>
      <PopoverTrigger
        className='bg-muted text-muted-foreground hover:bg-primary/10 hover:text-primary focus-visible:ring-ring inline-flex h-5 max-w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 text-xs focus-visible:ring-2'
        title={groups.join(' · ')}
        aria-label={`${t('Group')} · ${groups.join(', ')}`}
      >
        <span className='truncate'>{groups[0]}</span>
        <span className='shrink-0 border-s border-current/20 ps-1.5 font-medium'>
          +{groups.length - 1}
        </span>
      </PopoverTrigger>
      <PopoverContent className='w-fit max-w-72 p-3'>{list}</PopoverContent>
    </Popover>
  )
}
