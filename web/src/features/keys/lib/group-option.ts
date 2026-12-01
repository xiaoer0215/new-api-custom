import type { getUserGroups } from '@/lib/api'
import { getGroupDisplayName } from '@/lib/group-display'

type UserGroups = NonNullable<Awaited<ReturnType<typeof getUserGroups>>['data']>

export function apiKeyGroupOption(
  value: string,
  info: UserGroups[string],
  language: string
) {
  const compensation = Boolean(
    info.compensation_expires_at &&
    info.compensation_route &&
    info.compensation_route !== value
  )
  return {
    value,
    label: compensation
      ? value
      : getGroupDisplayName(value, info.display_name_localized, language),
    compensation,
    ratio: info.ratio,
    models: info.models ?? [],
  }
}
