export function isInlineSvgMarkup(value: unknown) {
  const trimmed = String(value || '').trim()
  return (
    trimmed.startsWith('<svg') ||
    (trimmed.startsWith('<?xml') && trimmed.includes('<svg'))
  )
}

export function normalizeUserGroupText(value: unknown) {
  return String(value || '')
    .trim()
    .toLowerCase()
}

function removeSvgRootSizingStyle(styleValue: string) {
  const blockedProps = new Set([
    'width',
    'height',
    'min-width',
    'min-height',
    'max-width',
    'max-height',
  ])

  return String(styleValue || '')
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item) => {
      const propName = item.split(':')[0]?.trim().toLowerCase()
      return propName && !blockedProps.has(propName)
    })
    .join('; ')
}

export function normalizeInlineSvgMarkup(value: unknown) {
  const trimmed = String(value || '').trim()
  if (!isInlineSvgMarkup(trimmed)) {
    return trimmed
  }

  return trimmed.replace(/<svg\b([^>]*)>/i, (_match, attrs = '') => {
    let rootStyle = ''
    const nextAttrs = attrs
      .replaceAll(/\swidth\s*=\s*(['"]).*?\1/gi, '')
      .replaceAll(/\sheight\s*=\s*(['"]).*?\1/gi, '')
      .replaceAll(/\spreserveAspectRatio\s*=\s*(['"]).*?\1/gi, '')
      .replace(
        /\sstyle\s*=\s*(['"])(.*?)\1/i,
        (_match: string, _quote: string, styleValue: string) => {
          rootStyle = removeSvgRootSizingStyle(styleValue)
          return ''
        }
      )

    const normalizedStyle = [
      'display:block',
      rootStyle,
      'max-width:100%',
      'max-height:100%',
    ]
      .filter(Boolean)
      .join('; ')

    return `<svg${nextAttrs} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style="${normalizedStyle}">`
  })
}

export function sanitizeInlineSvgMarkup(value: unknown) {
  return normalizeInlineSvgMarkup(value)
    .replaceAll(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replaceAll(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replaceAll(/\son[a-z-]+\s*=\s*(['"]).*?\1/gi, '')
    .replaceAll(
      /\s(?:href|xlink:href)\s*=\s*(['"])\s*javascript:[\s\S]*?\1/gi,
      ''
    )
}

export function resolveUserGroupIconSrc(value: unknown) {
  const trimmed = String(value || '').trim()
  if (!trimmed) {
    return ''
  }

  if (isInlineSvgMarkup(trimmed)) {
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
      sanitizeInlineSvgMarkup(trimmed)
    )}`
  }

  return trimmed
}

export function normalizeUserGroupIconsMap(groupIcons: unknown) {
  const nextMap: Record<string, string> = {}
  if (
    !groupIcons ||
    typeof groupIcons !== 'object' ||
    Array.isArray(groupIcons)
  ) {
    return nextMap
  }

  for (const [key, value] of Object.entries(
    groupIcons as Record<string, unknown>
  )) {
    const normalizedKey = normalizeUserGroupText(key)
    if (!normalizedKey) continue
    nextMap[normalizedKey] = String(value ?? '').trim()
  }

  return nextMap
}

export function resolveUserGroupIconValue({
  currentGroup,
  currentGroupDisplayName,
  groupIcons,
  userUsableGroups,
}: {
  currentGroup: string
  currentGroupDisplayName: string
  groupIcons: unknown
  userUsableGroups?: Record<string, string>
}) {
  const iconMap =
    groupIcons && typeof groupIcons === 'object' && !Array.isArray(groupIcons)
      ? (groupIcons as Record<string, unknown>)
      : {}
  const normalizedGroupIcons = normalizeUserGroupIconsMap(iconMap)

  const pickGroupIcon = (candidate: string) => {
    const directMatch = String(iconMap?.[candidate] || '').trim()
    if (directMatch) {
      return directMatch
    }
    return normalizedGroupIcons[normalizeUserGroupText(candidate)] || ''
  }

  const candidates = [currentGroup, currentGroupDisplayName]
  if (normalizeUserGroupText(currentGroup) === 'default') {
    candidates.push('普通用户', '默认分组', '默认')
  }

  Object.entries(userUsableGroups || {}).forEach(([groupKey, groupLabel]) => {
    const normalizedKey = normalizeUserGroupText(groupKey)
    const normalizedLabel = normalizeUserGroupText(groupLabel)
    const normalizedCurrent = normalizeUserGroupText(currentGroup)
    const normalizedDisplay = normalizeUserGroupText(currentGroupDisplayName)
    if (
      normalizedKey === normalizedCurrent ||
      normalizedLabel === normalizedCurrent ||
      normalizedKey === normalizedDisplay ||
      normalizedLabel === normalizedDisplay
    ) {
      candidates.push(groupKey, groupLabel)
    }
  })

  for (const candidate of candidates) {
    const matched = pickGroupIcon(candidate)
    if (matched) {
      return matched
    }
  }

  return ''
}
