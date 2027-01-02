import type { EmailTemplate } from './email-template-api'

export const EMAIL_TEMPLATE_IMPORT_PREFIX = 'new-api-email-template:v1\n'
export const EMAIL_TEMPLATE_BUNDLE_PREFIX = 'new-api-email-template-bundle:v1\n'
export const MAX_EMAIL_TEMPLATE_BYTES = 64 * 1024

export function buildEmailTemplateBundleText(
  templates: EmailTemplate[]
): string {
  return `${JSON.stringify({ templates }, null, 2)}\n`
}

export function buildEmailTemplateBlocks(templates: EmailTemplate[]): string {
  return templates
    .map(
      ({ event, language, subject, html }) =>
        EMAIL_TEMPLATE_IMPORT_PREFIX +
        JSON.stringify({ event, language, subject, html })
    )
    .join('\n\n')
}

export const emailTemplateVariables: Record<string, string[]> = {
  verification: ['SystemName', 'Code', 'Minutes', 'LogoURL'],
  password_reset: ['SystemName', 'Link', 'Minutes', 'LogoURL'],
  email_binding_new: ['SystemName', 'Code', 'Minutes', 'LogoURL'],
  email_binding_old: ['SystemName', 'Code', 'Minutes', 'LogoURL'],
  security_key: ['SystemName', 'Code', 'Minutes', 'LogoURL'],
  red_packet: ['SystemName', 'Code', 'Minutes', 'LogoURL'],
  account_security: ['SystemName', 'Event', 'Advice', 'LogoURL'],
  user_notification: ['SystemName', 'Title', 'Content', 'LogoURL'],
  ops_alert: ['SystemName', 'Title', 'Content', 'LogoURL'],
  ticket_update: [
    'SystemName',
    'Title',
    'TicketID',
    'TicketTitle',
    'Status',
    'Actor',
    'Content',
    'Link',
    'LogoURL',
  ],
  security_audit: ['Title', 'Content'],
  topup_credited: [
    'SystemName',
    'Amount',
    'PaidAmount',
    'PaymentMethod',
    'TradeNo',
    'CompletedAt',
    'LogoURL',
  ],
  affiliate_commission: [
    'SystemName',
    'Commission',
    'Percentage',
    'CommissionKind',
    'State',
    'AvailableAt',
    'LogoURL',
  ],
  affiliate_withdrawal: [
    'SystemName',
    'RequestedAmount',
    'PaidAmount',
    'ReturnedAmount',
    'AccountType',
    'Status',
    'ProcessedAt',
    'LogoURL',
  ],
  quota_time_warning: [
    'SystemName',
    'Rate',
    'Balance',
    'Minutes',
    'Tier',
    'LogoURL',
  ],
}

// Kept for existing templates only. The server anonymizes these values.
const legacyOptionalVariables = new Map([
  ['affiliate_commission', ['Invitee', 'TradeNo', 'TopUpAmount']],
  ['affiliate_withdrawal', ['ReviewNote', 'WithdrawalID']],
])

export function isSupportedEmailTemplate(item: EmailTemplate) {
  return (
    Object.hasOwn(emailTemplateVariables, item.event) &&
    ['zh-CN', 'zh-TW', 'en'].includes(item.language)
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseJson(text: string): unknown {
  return JSON.parse(text) as unknown
}

export function parseEmailTemplateImportText(text: string): unknown[] {
  const normalized = text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').trim()
  if (!normalized) throw new Error('empty')

  if (normalized.startsWith('{') || normalized.startsWith('[')) {
    const value = parseJson(normalized)
    if (Array.isArray(value)) return value
    if (!isRecord(value)) throw new Error('invalid-json')
    if (Array.isArray(value.templates)) return value.templates
    if ('event' in value) return [value]
    throw new Error('invalid-json')
  }

  if (normalized.startsWith(EMAIL_TEMPLATE_BUNDLE_PREFIX)) {
    const value = parseJson(
      normalized.slice(EMAIL_TEMPLATE_BUNDLE_PREFIX.length).trim()
    )
    if (!isRecord(value) || !Array.isArray(value.templates)) {
      throw new Error('invalid-bundle')
    }
    return value.templates
  }

  const records: unknown[] = []
  let cursor = 0
  while (cursor < normalized.length) {
    while (/\s/.test(normalized[cursor] ?? '')) cursor += 1
    if (cursor >= normalized.length) break
    if (!normalized.startsWith(EMAIL_TEMPLATE_IMPORT_PREFIX, cursor)) {
      throw new Error('invalid-prefix')
    }

    const jsonStart = cursor + EMAIL_TEMPLATE_IMPORT_PREFIX.length
    const nextPrefix = normalized.indexOf(
      `\n${EMAIL_TEMPLATE_IMPORT_PREFIX}`,
      jsonStart
    )
    const jsonText = normalized
      .slice(jsonStart, nextPrefix < 0 ? normalized.length : nextPrefix)
      .trim()
    records.push(parseJson(jsonText))
    if (nextPrefix < 0) break
    cursor = nextPrefix + 1
  }

  if (records.length === 0) throw new Error('empty')
  return records
}

export function emailTemplateVariableIssues(item: EmailTemplate) {
  const fields = new Set<string>()
  for (const part of [item.subject, item.html]) {
    for (const match of part.matchAll(
      /\{\{(?:-[ \t\r\n]+)?[ \t\r\n]*\.([A-Za-z][A-Za-z0-9]*)[ \t\r\n]*(?:[ \t\r\n]-)?\}\}/g
    )) {
      fields.add(match[1])
    }
  }
  const allowed = isSupportedEmailTemplate(item)
    ? emailTemplateVariables[item.event]
    : []
  const missing = allowed.filter(
    (field) => field !== 'LogoURL' && !fields.has(field)
  )
  const legacy = legacyOptionalVariables.get(item.event)
  const unknown = [...fields].filter(
    (field) => !allowed.includes(field) && !legacy?.includes(field)
  )
  return {
    missing: missing.map((field) => `{{.${field}}}`),
    unknown: unknown.map((field) => `{{.${field}}}`),
  }
}

export function validateEmailTemplateImport(
  entries: unknown[],
  availableTemplates: EmailTemplate[]
): EmailTemplate[] {
  if (entries.length === 0 || entries.length > availableTemplates.length) {
    throw new Error('invalid-count')
  }

  const available = new Map(
    availableTemplates
      .filter(isSupportedEmailTemplate)
      .map((item) => [`${item.event}\u0000${item.language}`, item])
  )
  const seen = new Set<string>()
  const imported: EmailTemplate[] = []

  for (const entry of entries) {
    if (!isRecord(entry)) throw new Error('invalid-entry')
    const event = entry.event
    const language = entry.language
    const subject = entry.subject
    const html = entry.html
    if (
      typeof event !== 'string' ||
      typeof language !== 'string' ||
      typeof subject !== 'string' ||
      typeof html !== 'string'
    ) {
      throw new Error('invalid-entry')
    }

    const key = `${event}\u0000${language}`
    const target = available.get(key)
    if (!target || seen.has(key)) throw new Error('unsupported-or-duplicate')
    const draft = { ...target, subject, html }
    if (!isValidEmailTemplateDraft(draft)) throw new Error('invalid-content')
    seen.add(key)
    imported.push(draft)
  }

  return imported
}

export function isValidEmailTemplateDraft(item: EmailTemplate): boolean {
  const { missing, unknown } = emailTemplateVariableIssues(item)
  return (
    isSupportedEmailTemplate(item) &&
    !!item.subject.trim() &&
    !!item.html.trim() &&
    [...item.subject].length <= 500 &&
    !/[\r\n]/.test(item.subject) &&
    !item.subject.includes('\0') &&
    new TextEncoder().encode(item.html).byteLength <=
      MAX_EMAIL_TEMPLATE_BYTES &&
    missing.length === 0 &&
    unknown.length === 0
  )
}
