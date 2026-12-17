import { Link, useNavigate } from '@tanstack/react-router'
import { ClipboardList, FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ConsoleTabs } from '@/components/console/inbox'
import {
  PageNavigation,
  pageNavigationLink,
} from '@/components/layout/components/page-navigation'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'

export function LogSectionTabs({ current }: { current: 'common' | 'audit' }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const common = useIsSidebarModuleVisible('/usage-logs/common')
  const audit = useIsSidebarModuleVisible('/usage-logs/audit')
  const drawing = useIsSidebarModuleVisible('/usage-logs/drawing')
  const tasks = useIsSidebarModuleVisible('/usage-logs/task')
  const views = []
  if (common || current === 'common') {
    views.push({ value: 'common', label: t('Common Logs') })
  }
  if (drawing) views.push({ value: 'drawing', label: t('Drawing Logs') })
  if (tasks) views.push({ value: 'task', label: t('Task Logs') })
  if (audit || current === 'audit') {
    views.push({ value: 'audit', label: t('Audit Logs') })
  }
  return (
    <ConsoleTabs
      label={t('Logs')}
      value={current}
      views={views}
      onChange={(value) => {
        if (value === current) return
        if (value === 'audit') void navigate({ to: '/usage-logs/audit' })
        else if (
          value === 'common' ||
          value === 'task' ||
          value === 'drawing'
        ) {
          void navigate({
            to: '/usage-logs/$section',
            params: { section: value },
          })
        }
      }}
      className='max-w-full [&_[role=tablist]]:h-12'
    />
  )
}

export function LogPageNavigation({
  current,
}: {
  current: 'common' | 'audit'
}) {
  const { t } = useTranslation()
  const usageVisible = useIsSidebarModuleVisible('/usage-logs/common')
  const auditVisible = useIsSidebarModuleVisible('/usage-logs/audit')

  if (!usageVisible && !auditVisible) {
    return (
      <h2 className='text-base font-bold sm:text-lg'>
        {t(current === 'common' ? 'Usage Logs' : 'Audit Logs')}
      </h2>
    )
  }

  return (
    <PageNavigation label={t('Logs')}>
      {usageVisible && (
        <Link
          to='/usage-logs/$section'
          params={{ section: 'common' }}
          search={current === 'common' ? true : {}}
          aria-current={current === 'common' ? 'page' : undefined}
          className={`${pageNavigationLink} aria-[current=page]:text-primary aria-[current=page]:after:bg-primary`}
        >
          <FileText
            className='size-4 shrink-0 text-current'
            aria-hidden='true'
          />
          {t('Usage Logs')}
        </Link>
      )}
      {auditVisible && (
        <Link
          to='/usage-logs/audit'
          search={current === 'audit' ? true : {}}
          aria-current={current === 'audit' ? 'page' : undefined}
          className={`${pageNavigationLink} aria-[current=page]:text-primary aria-[current=page]:after:bg-primary`}
        >
          <ClipboardList
            className='size-4 shrink-0 text-current'
            aria-hidden='true'
          />
          {t('Audit Logs')}
        </Link>
      )}
    </PageNavigation>
  )
}
