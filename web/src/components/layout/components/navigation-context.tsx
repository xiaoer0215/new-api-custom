import { useLocation } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useSidebarView } from '@/hooks/use-sidebar-view'
import { resolvePageTitleKey } from '@/lib/document-title'

import { checkIsActive } from '../lib/url-utils'

export function NavigationContext() {
  const { t } = useTranslation()
  const href = useLocation({ select: (location) => location.href })
  const { navGroups } = useSidebarView()
  const items = navGroups.flatMap((group) =>
    group.items.flatMap((item) => item.items ?? [item])
  )
  const current = items.find((item) => checkIsActive(href, item))
  const path = href.split(/[?#]/, 1)[0]
  let titleKey = resolvePageTitleKey(path)
  if (path === '/usage-logs/common') titleKey = 'Usage Logs'
  else if (/^\/ticket(?:\/|$)/.test(path)) titleKey = 'Ticket center'
  else if (/^\/console\/site_message(?:\/|$)/.test(path)) {
    titleKey = 'Message inbox'
  }
  const title = titleKey ? t(titleKey) : (current?.title ?? t('Console'))
  return (
    <nav className='navigation-context' aria-label={t('Quick links')}>
      <span className='navigation-context-parent'>{t('Workspace')}</span>
      <ChevronRight
        aria-hidden='true'
        className='text-muted-foreground/60 size-3 shrink-0'
      />
      <span className='min-w-0 truncate font-bold' aria-current='page'>
        {title}
      </span>
    </nav>
  )
}
