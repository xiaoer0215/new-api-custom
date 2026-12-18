import type { ReactNode } from 'react'

export function PageNavigation(props: { label: string; children: ReactNode }) {
  return (
    <nav
      aria-label={props.label}
      className='flex min-w-0 flex-wrap items-center gap-x-5 border-b sm:gap-x-6'
    >
      {props.children}
    </nav>
  )
}

export const pageNavigationLink =
  'relative inline-flex min-h-11 items-center gap-2 py-2 text-sm leading-tight font-medium whitespace-nowrap text-muted-foreground outline-offset-2 hover:text-foreground aria-[current=page]:font-semibold aria-[current=page]:text-brand-ink aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:-bottom-px aria-[current=page]:after:h-0.5 aria-[current=page]:after:bg-brand'
