export function channelLabel(id: number, name?: string, groups?: string) {
  const names = groups
    ?.split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  return [[`#${id}`, name].filter(Boolean).join(' '), names?.join(', ')]
    .filter(Boolean)
    .join(' · ')
}
