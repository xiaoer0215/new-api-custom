export interface RedPacket {
  id: number
  title: string
  description: string
  title_i18n?: Record<string, string> | string
  description_i18n?: Record<string, string> | string
  total_quota: number
  packet_count: number
  remaining_quota: number
  remaining_count: number
  start_at: number
  expire_at: number
  status: string
  template?: 1 | 2 | 3 | 4 | 5 | 6
  min_registration_days?: number
  min_consumed_quota?: number
  eligibility_mode?: 'any' | 'all'
  allowed_groups?: string
  whitelist_user_ids?: string
  blacklist_user_ids?: string
  prevent_duplicate_ip?: boolean
  prevent_duplicate_device?: boolean
  prevent_associated_accounts?: boolean
  eligible?: boolean
  eligibility_reasons?: string[]
  created_by?: number
  sender_name?: string
  claimed?: boolean
  claimed_quota?: number
  claimed_at?: number
  created_at: number
}

export interface RedPacketClaim {
  id: number
  red_packet_id: number
  user_id: number
  quota: number
  claimed_at: number
}

export interface RedPacketRecipient {
  id: number
  username: string
  display_name: string
  email?: string
}

export function serializeRedPacketRecipientIds(
  recipients: RedPacketRecipient[]
): string {
  return [...new Set(recipients.map((recipient) => recipient.id))].join(',')
}

export function getLocalizedRedPacketText(
  localized: Record<string, string> | string | undefined,
  fallback: string,
  language?: string
): string {
  let values: Record<string, string> = {}
  if (typeof localized === 'string') {
    try {
      const parsed: unknown = JSON.parse(localized)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        values = Object.fromEntries(
          Object.entries(parsed).filter(
            ([, value]) => typeof value === 'string' && value.trim() !== ''
          )
        )
      }
    } catch {
      values = {}
    }
  } else if (localized && typeof localized === 'object') {
    values = Object.fromEntries(
      Object.entries(localized).filter(
        ([, value]) => typeof value === 'string' && value.trim() !== ''
      )
    )
  }

  const normalized = String(language || '')
    .replaceAll('_', '-')
    .toLowerCase()
  const candidates = normalized.startsWith('zh')
    ? ['zh', 'zh-TW', 'en']
    : ['en', 'zh', 'zh-TW']
  for (const candidate of candidates) {
    const key = Object.keys(values).find(
      (item) =>
        item.toLowerCase().replaceAll('_', '-') === candidate.toLowerCase()
    )
    if (key && values[key].trim()) return values[key].trim()
  }
  const first = Object.values(values).find((value) => value.trim())
  return first?.trim() || fallback
}
