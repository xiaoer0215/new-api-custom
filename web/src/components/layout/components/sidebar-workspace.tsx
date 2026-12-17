import { Link } from '@tanstack/react-router'
import { Plug, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SidebarMenuButton, useSidebar } from '@/components/ui/sidebar'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { localizedNavigationHref } from '@/i18n/language-routing'

import type { arrangeSidebarItems } from '../lib/sidebar-sections'
import type { NavItem, NavLink } from '../types'
import { NavGroup } from './nav-group'

const connectionGuides = [
  ['CC Switch', 'cc-switch'],
  ['magpie', 'magpie'],
  ['Claude Code/Desktop', 'claude-code'],
  ['Codex', 'codex'],
  ['DeepSeek Harness', 'deepseek-harness'],
  ['pi', 'pi'],
].map(([title, slug]) => ({
  title,
  url: '/connect/' + slug,
  icon: ({ className }: { className?: string }) => (
    <img
      className={`guide-nav-icon ${className ?? ''}`}
      width='18'
      height='18'
      alt=''
      src={`/sub2api-docs/agent-icons/${slug}.${slug === 'cc-switch' ? 'png' : 'svg'}`}
    />
  ),
}))

function WorkspaceSection(props: {
  title: string
  items: NavItem[]
  section: string
}) {
  if (!props.items.length) return null
  return (
    <section className='workspace-section' data-section={props.section}>
      <p className='workspace-caption'>{props.title}</p>
      <div className='workspace-section-links'>
        <NavGroup title='' items={props.items} />
      </div>
    </section>
  )
}

export function SidebarWorkspace(props: {
  sections: ReturnType<typeof arrangeSidebarItems>
}) {
  const { t } = useTranslation()
  const build = props.sections.build
  const showGuides = useIsSidebarModuleVisible('/connect')
  const dashboard = props.sections.overview.find(
    (item) => 'url' in item && item.url === '/dashboard/overview'
  ) as NavLink | undefined
  const dashboardEntry =
    dashboard && 'url' in dashboard
      ? {
          ...dashboard,
          title: t('Dashboard overview'),
          url: '/dashboard/overview' as const,
          activeUrls: ['/dashboard/overview', '/dashboard/models'],
        }
      : null
  return (
    <div className='workspace-navigation'>
      <div className='workspace-overview'>
        {dashboardEntry && <NavGroup title='' items={[dashboardEntry]} />}
      </div>
      <WorkspaceSection
        section='build'
        title={t('Create & integrate')}
        items={
          showGuides
            ? [
                ...build,
                {
                  title: t('Connection guides'),
                  icon: Plug,
                  keepGroupedWhenCollapsed: true,
                  items: connectionGuides,
                },
              ]
            : build
        }
      />
      <WorkspaceSection
        section='monitor'
        title={t('Usage & services')}
        items={props.sections.monitor}
      />
      <WorkspaceSection
        section='account'
        title={t('Account & plans')}
        items={props.sections.account}
      />
    </div>
  )
}

export function SidebarAdminMenu(props: { items: NavItem[] }) {
  const { t } = useTranslation()
  const { setOpenMobile } = useSidebar()
  const [open, setOpen] = useState(false)
  const links = props.items.flatMap(
    (item) => item.items ?? (item.url ? [item] : [])
  )
  if (!links.length) return null
  return (
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            tooltip={t('Admin console')}
            className='workspace-admin-trigger'
          />
        }
      >
        <Settings2 aria-hidden='true' />
        <span className='workspace-section-title'>{t('Admin console')}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side='top'
        align='start'
        className='site-navigation-dropdown max-h-[60dvh] w-60 overflow-y-auto'
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('Admin console')}</DropdownMenuLabel>
          {links.map((item) => (
            <DropdownMenuItem
              key={String(item.url)}
              onClick={() => {
                setOpen(false)
                setOpenMobile(false)
              }}
              render={
                item.external ? (
                  <a
                    href={localizedNavigationHref(String(item.url))}
                    target='_blank'
                    rel='noopener noreferrer'
                  />
                ) : (
                  <Link to={item.url} />
                )
              }
            >
              {item.icon && <item.icon aria-hidden='true' className='size-4' />}
              <span>{item.title}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
