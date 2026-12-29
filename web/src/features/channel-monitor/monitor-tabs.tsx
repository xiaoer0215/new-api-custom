import {
  Activity,
  Braces,
  ChartNoAxesCombined,
  ChevronsUp,
  CircleAlert,
  Layers,
  List,
  Settings,
  SlidersHorizontal,
  Stethoscope,
  Users,
} from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

import type { ChannelMonitorTabKey } from './section-registry'

const sections = [
  ['stability', 'Stability channel board', Activity],
  ['groups', 'Group status', Layers],
  ['users', 'User monitor board', Users],
  ['failed', 'Failed models', CircleAlert],
  ['priority', 'Channel dynamic priority optimization', ChevronsUp],
  ['diagnostics', 'Diagnostic center', Stethoscope],
  ['dispatch', 'Dispatch management', SlidersHorizontal],
  ['history', 'History trend', ChartNoAxesCombined],
  ['settings', 'Monitor settings', Settings],
  ['code', 'Code configuration', Braces],
] as const

export function MonitorTabs({
  tab,
  select,
  ...counts
}: {
  tab: ChannelMonitorTabKey
  select: (key: ChannelMonitorTabKey) => void
  groups: number
  failed: number
  diagnostics: number
}) {
  const { t } = useTranslation()
  const viewport = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState(false)
  useLayoutEffect(() => {
    const el = viewport.current
    if (!el) return
    const update = () => {
      const list = el.firstElementChild
      if (!list) return
      const width = el.parentElement?.clientWidth ?? el.clientWidth
      setOverflow(list.scrollWidth > width + 1)
      const current = el.querySelector<HTMLElement>('[aria-selected="true"]')
      if (!current) return
      const box = current.getBoundingClientRect(),
        frame = el.getBoundingClientRect()
      if (box.left < frame.left) el.scrollLeft += box.left - frame.left
      else if (box.right > frame.right) el.scrollLeft += box.right - frame.right
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    update()
    return () => observer.disconnect()
  }, [tab])
  return (
    <div className='console-tabs flex min-w-0 flex-1 items-center'>
      <div
        ref={viewport}
        className='no-scrollbar min-w-0 flex-1 overflow-x-auto'
      >
        <TabsList
          variant='line'
          aria-label={t('Channel monitor overview')}
          className='flex w-max gap-0 p-0 group-data-horizontal/tabs:h-12 @6xl:gap-1'
        >
          {sections.map(([key, label, Icon]) => {
            const count =
              key === 'groups' || key === 'failed' || key === 'diagnostics'
                ? counts[key]
                : undefined
            return (
              <TabsTrigger
                key={key}
                value={key}
                className='group/section text-muted-foreground data-active:text-primary dark:data-active:text-primary after:bg-primary h-full flex-none gap-1.5 rounded-none border-0 px-2 text-[13px] group-data-horizontal/tabs:after:inset-x-2 group-data-horizontal/tabs:after:bottom-0 focus-visible:ring-inset data-active:font-semibold @7xl:px-2.5'
              >
                <Icon aria-hidden className='size-3.5' />
                {t(label)}
                {count !== undefined && (
                  <span
                    className={cn(
                      'bg-muted text-muted-foreground min-w-4 rounded-[.25rem] px-1 text-center text-[11px] leading-4 font-medium tabular-nums group-data-active/section:bg-primary/10 group-data-active/section:text-primary',
                      key === 'failed' &&
                        count > 0 &&
                        'bg-destructive/10 text-destructive'
                    )}
                  >
                    {count}
                  </span>
                )}
              </TabsTrigger>
            )
          })}
        </TabsList>
      </div>
      {overflow && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={
              <Button
                size='icon-sm'
                variant='ghost'
                aria-label={t('More')}
                className='shrink-0 rounded-lg'
              />
            }
          >
            <List />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end'>
            {sections.map(([key, label, Icon]) => (
              <DropdownMenuItem
                key={key}
                onClick={() => select(key)}
                className={cn(tab === key && 'bg-accent text-primary')}
              >
                <Icon />
                {t(label)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
