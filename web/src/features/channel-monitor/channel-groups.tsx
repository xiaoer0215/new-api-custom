export function ChannelGroups({ group }: { group: string }) {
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
  return (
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
}
