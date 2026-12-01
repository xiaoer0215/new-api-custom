export const CONTACT_LABELS = {
  telegram_group: 'Telegram group',
  telegram_personal: 'Telegram direct message',
  email: 'Email',
  ticket: 'Support tickets',
  legacy_primary: 'Contact method 1',
  legacy_secondary: 'Contact method 2',
} as const

export type ContactKind = keyof typeof CONTACT_LABELS
export interface ContactMethod {
  kind: ContactKind
  enabled: boolean
  address: string
  image: string
  title: string
  title_zh: string
  caption: string
  caption_zh: string
}

function field(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function parseRows(raw: unknown): ContactMethod[] {
  let rows = raw
  if (typeof rows === 'string') {
    try {
      rows = JSON.parse(rows)
    } catch {
      return []
    }
  }
  if (!Array.isArray(rows)) return []
  const seen = new Set<string>()
  return rows.flatMap((row) => {
    if (!row || !Object.hasOwn(CONTACT_LABELS, row.kind) || seen.has(row.kind))
      return []
    seen.add(row.kind)
    return [
      {
        kind: row.kind,
        enabled: row.enabled === true,
        address: field(row.address),
        image: field(row.image),
        title: field(row.title),
        title_zh: field(row.title_zh),
        caption: field(row.caption),
        caption_zh: field(row.caption_zh),
      },
    ]
  })
}

function legacyContacts(values: Record<string, unknown>): ContactMethod[] {
  return (['legacy_primary', 'legacy_secondary'] as const)
    .map((kind, i) => {
      const n = i ? '2' : ''
      return {
        kind,
        enabled: values['contact' + n + '_enabled'] === true,
        address: '',
        image: field(values['contact_image' + n]),
        title: field(values['contact_title' + n]),
        title_zh: field(values['contact' + n + '_title_zh_tw']),
        caption: field(values['contact_caption' + n]),
        caption_zh: field(values['contact' + n + '_caption_zh_tw']),
      }
    })
    .filter(
      (m) =>
        m.enabled ||
        m.title ||
        m.title_zh ||
        m.caption ||
        m.caption_zh ||
        m.image
    )
}

function configured(values: Record<string, unknown>) {
  if (values.contact_methods == null || values.contact_methods === '')
    return legacyContacts(values)
  return parseRows(values.contact_methods)
}

export function getContactDraft(
  values: Record<string, unknown>
): ContactMethod[] {
  const rows = configured(values)
  return (Object.keys(CONTACT_LABELS) as ContactKind[]).flatMap((kind) => {
    const saved = rows.find((row) => row.kind === kind)
    if (saved) return [saved]
    if (kind.startsWith('legacy_')) return []
    return [
      {
        kind,
        enabled: false,
        address: '',
        image: '',
        title: '',
        title_zh: '',
        caption: '',
        caption_zh: '',
      },
    ]
  })
}

export function getPublicContacts(
  status?: Record<string, unknown> | null
): ContactMethod[] {
  return configured(status ?? {})
    .filter(
      (m) =>
        m.enabled &&
        (m.kind === 'ticket' ||
          m.image ||
          m.address ||
          m.title ||
          m.title_zh ||
          m.caption ||
          m.caption_zh)
    )
    .slice(0, 2)
}

const telegramName = /^[a-z][a-z0-9_]{3,31}$/i
function telegramHref(value: string, group: boolean): string {
  if (value.startsWith('@')) {
    const name = value.slice(1)
    return telegramName.test(name) ? 'https://t.me/' + name : ''
  }
  const match = value.match(/^(?:https?:\/\/)?t\.me\/([^?#\s]+?)\/?$/i)
  if (!match) return ''
  const path = match[1]
  if (
    telegramName.test(path) ||
    (group && /^(?:\+|joinchat\/)[a-z0-9_-]+$/i.test(path))
  )
    return 'https://t.me/' + path
  return ''
}

export function contactHref(m: ContactMethod): string {
  const value = m.address.trim()
  if (m.kind === 'ticket') return '/ticket'
  if (m.kind === 'telegram_group' || m.kind === 'telegram_personal')
    return telegramHref(value, m.kind === 'telegram_group')
  if (m.kind === 'email') {
    const address = value
    return /^[^\s@/?#&:]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(address)
      ? 'mailto:' + address
      : ''
  }
  const text = value || [m.caption, m.caption_zh].join(' ')
  const email = text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0]
  if (email) return 'mailto:' + email
  const url = text.match(/https?:\/\/[^\s<>"']+/i)?.[0]
  if (url) return url
  const handle = text.match(/(?:^|\s)(@[a-z]\w{3,31})(?=$|\s)/i)?.[1]
  return handle ? telegramHref(handle, true) : ''
}
