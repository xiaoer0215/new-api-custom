import { useLocation } from '@tanstack/react-router'
import { ChevronRight, PanelsTopLeft, LayoutDashboard } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useSidebarView } from '@/hooks/use-sidebar-view'

import { checkIsActive } from '../lib/url-utils'

export function NavigationContext() {
  const { t } = useTranslation()
  const href = useLocation({ select: (location) => location.href })
  const { navGroups } = useSidebarView()
  const items = navGroups.flatMap((group) =>
    group.items.flatMap((item) => item.items ?? [item])
  )
  const current = items.find((item) => checkIsActive(href, item))
  const Icon = current?.icon ?? LayoutDashboard
  return (
    <nav className='navigation-context' aria-label={t('Quick links')}>
      <PanelsTopLeft
        aria-hidden='true'
        className='text-muted-foreground size-4 shrink-0'
      />
      <span className='navigation-context-parent'>{t('Workspace')}</span>
      <ChevronRight
        aria-hidden='true'
        className='text-muted-foreground/60 size-3 shrink-0'
      />
      <Icon
        aria-hidden='true'
        className='size-4 shrink-0 text-[var(--nav-accent)]'
      />
      <span className='min-w-0 truncate font-bold' aria-current='page'>
        {current?.title ?? t('Console')}
      </span>
    </nav>
  )
}
