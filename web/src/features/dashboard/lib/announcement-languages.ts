import {
  INTERFACE_LANGUAGE_OPTIONS,
  normalizeInterfaceLanguage,
  type InterfaceLanguageCode,
} from '@/i18n/languages'

export function announcementLanguages(
  raw: unknown
): InterfaceLanguageCode[] | undefined {
  if (
    !Array.isArray(raw) ||
    raw.length < 1 ||
    raw.length > 2 ||
    new Set(raw).size !== raw.length
  ) {
    return
  }
  if (
    raw.every((code) =>
      INTERFACE_LANGUAGE_OPTIONS.some((option) => option.code === code)
    )
  ) {
    return raw
  }
}

export function localizedAnnouncements(
  status: Record<string, unknown> | null | undefined,
  language: string
) {
  type Row = Record<string, unknown>
  const list = (key: string): Row[] =>
    Array.isArray(status?.[key]) ? (status[key] as Row[]) : []
  const base = list('announcements')
  const english = list('announcements_en')
  const locale = normalizeInterfaceLanguage(language)
  const chinese = locale === 'zhCN' || locale === 'zhTW'
  const legacy = chinese ? list('announcements_zh_tw') : english
  const rows = new Map(
    (legacy.length ? legacy : base).map((row, i) => [row.id ?? i + 1, row])
  )
  const second = new Map(english.map((row, i) => [row.id ?? i + 1, row]))
  for (const [i, row] of base.entries()) {
    const languages = announcementLanguages(row.languages)
    if (!languages) continue
    let index = languages.indexOf(locale as InterfaceLanguageCode)
    if (index < 0 && chinese) {
      index = languages.findIndex((code) => code.startsWith('zh'))
    }
    if (index < 0) index = languages.indexOf('en')
    const id = row.id ?? i + 1
    rows.set(id, index === 1 ? (second.get(id) ?? row) : row)
  }
  return [...rows.values()]
}
