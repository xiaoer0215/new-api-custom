import { Link, useRouterState } from '@tanstack/react-router'
import { ChevronRight, Gauge } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Main } from '@/components/layout/components/main'

import { accountPages, currentAccountPage } from './account-pages'

import './accounts-frame.css'

export function AccountsFrame(props: {
  children: ReactNode
  actions?: ReactNode
  toolbar?: ReactNode
  narrow?: boolean
}) {
  const { t } = useTranslation()
  const path = useRouterState({ select: (state) => state.location.pathname })
  const active = currentAccountPage(path)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const selected = list.current?.querySelector<HTMLElement>(
      '[aria-current=page]'
    )
    if (
      selected &&
      list.current &&
      list.current.scrollWidth > list.current.clientWidth
    ) {
      list.current.scrollLeft =
        selected.offsetLeft - list.current.offsetLeft - 4
    }
  }, [active])
  const headerActions = document.querySelector('#account-area-actions')
  return (
    <Main className='account-operations-frame'>
      {props.actions &&
        headerActions &&
        createPortal(props.actions, headerActions)}
      <div className='shrink-0 border-b px-4 pt-4 pb-2 sm:px-6'>
        <nav aria-label={t('Accounts and upstreams')}>
          <div className='text-muted-foreground mb-2 flex items-center gap-1.5 text-xs'>
            <Link
              to='/admin/ops-center'
              className='hover:text-foreground flex items-center gap-1 rounded-md px-1 py-0.5'
            >
              <Gauge className='size-3.5' />
              {t('Operations center')}
            </Link>
            <ChevronRight className='size-3' />
            <span className='text-foreground font-medium'>
              {t('Accounts and upstreams')}
            </span>
          </div>
          <div
            ref={list}
            className='bg-muted/60 relative flex w-fit max-w-full [scrollbar-width:none] items-center gap-1 overflow-x-auto rounded-lg border p-1'
          >
            {accountPages.map((page) => (
              <Link
                key={page.to}
                to={page.to}
                aria-current={page === active ? 'page' : undefined}
                className={`inline-flex h-8 shrink-0 items-center rounded-md px-3 text-[13px] font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:ring-inset pointer-coarse:min-h-10 ${
                  page === active
                    ? 'bg-background text-foreground ring-border shadow-xs ring-1'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {t(page.label)}
              </Link>
            ))}
          </div>
        </nav>
        {props.toolbar && <div className='mt-2'>{props.toolbar}</div>}
        {props.actions && (
          <div className='mt-2 flex flex-wrap gap-2 xl:hidden'>
            {props.actions}
          </div>
        )}
      </div>
      <div className='min-h-0 min-w-0 flex-1 overflow-auto p-4 sm:p-6'>
        <div
          className={
            props.narrow
              ? 'mx-auto w-full max-w-6xl space-y-5'
              : 'w-full min-w-0 space-y-4'
          }
        >
          {props.children}
        </div>
      </div>
    </Main>
  )
}
