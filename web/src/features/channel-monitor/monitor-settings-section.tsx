import { useId, type ReactNode } from 'react'

export function MonitorSettingsSection(props: {
  title: string
  description: string
  children: ReactNode
}) {
  const titleId = useId()
  const descriptionId = useId()
  return (
    <section
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className='bg-card min-w-0 space-y-4 rounded-md border p-4 sm:p-5'
    >
      <div className='border-primary/60 min-w-0 border-l-2 pl-3'>
        <h3 id={titleId} className='text-sm leading-5 font-semibold'>
          {props.title}
        </h3>
        <p
          id={descriptionId}
          className='text-muted-foreground mt-1 max-w-3xl text-xs leading-5'
        >
          {props.description}
        </p>
      </div>
      {props.children}
    </section>
  )
}

export function MonitorSettingsGrid(props: { children: ReactNode }) {
  return (
    <div className='grid min-w-0 grid-cols-1 items-start gap-x-4 gap-y-4 sm:grid-cols-2 2xl:grid-cols-3'>
      {props.children}
    </div>
  )
}
