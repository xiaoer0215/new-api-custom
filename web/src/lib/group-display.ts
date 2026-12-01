export type GroupDisplayName = {
  en?: string
  zh?: string
  zh_cn?: string
  zh_tw?: string
  description_en?: string
}

export type GroupInfo = {
  desc?: string
  ratio?: number | string
  display_name?: GroupDisplayName
}

function isChinese(language: string) {
  return language.toLowerCase().replace('_', '-').startsWith('zh')
}

export function getGroupDisplayName(
  group: string,
  displayName: GroupDisplayName | undefined,
  language: string
) {
  const key = group.trim()
  if (!key) return ''
  if (isChinese(language)) {
    return (
      displayName?.zh_tw?.trim() ||
      displayName?.zh?.trim() ||
      displayName?.zh_cn?.trim() ||
      displayName?.en?.trim() ||
      key
    )
  }
  return displayName?.en?.trim() || key
}

export function getGroupDescription(
  info: GroupInfo | undefined,
  displayName: GroupDisplayName | undefined,
  language: string
) {
  if (isChinese(language)) {
    return info?.desc?.trim() || ''
  }
  return displayName?.description_en?.trim() || info?.desc?.trim() || ''
}

export function getGroupOptionLabel(
  group: string,
  info: GroupInfo | undefined,
  language: string,
  displayNames?: Record<string, GroupDisplayName>
) {
  return getGroupDisplayName(
    group,
    info?.display_name || displayNames?.[group],
    language
  )
}
