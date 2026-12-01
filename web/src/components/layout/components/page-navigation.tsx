import type { ReactNode } from 'react'

export function PageNavigation(props: { label: string; children: ReactNode }) {
  return (
    <nav
      aria-label={props.label}
      className='flex min-w-0 flex-wrap items-center gap-x-5 border-b border-slate-300/75 pb-1 sm:gap-x-7 dark:border-slate-600/75'
    >
      {props.children}
    </nav>
  )
}

export const pageNavigationLink =
  'relative inline-flex min-h-11 items-center gap-2 py-2 text-sm leading-tight font-semibold whitespace-nowrap text-muted-foreground outline-offset-2 hover:text-foreground sm:text-base aria-[current=page]:text-foreground aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:bottom-0 aria-[current=page]:after:h-0.5 aria-[current=page]:after:bg-[var(--workspace-accent,#ed705f)]'
