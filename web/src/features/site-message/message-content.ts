/*
Copyright (C) 2023-2026 QuantumNous
*/
import type { SiteMessage, SiteMessageDraft } from './types'

export function isChineseLanguage(lang?: string) {
  return String(lang || '')
    .toLowerCase()
    .startsWith('zh')
}

export function fieldText(
  message: SiteMessage | null | undefined,
  lang: string | undefined,
  key: 'title' | 'content'
) {
  if (!message) return ''
  const primary = isChineseLanguage(lang) ? `${key}_zh` : `${key}_en`
  const fallback = isChineseLanguage(lang) ? `${key}_en` : `${key}_zh`
  return (
    (message[primary as keyof SiteMessage] as string | undefined) ||
    (message[fallback as keyof SiteMessage] as string | undefined) ||
    ''
  )
}

// Only structured new-IP alerts have an address. Older login messages keep
// their original title and body, including when the reader changes language.
export function signInNotice(
  message: SiteMessage | undefined,
  t: (key: string) => string
) {
  if (message?.source !== 'account.login') return null
  const lines = plainText(message.content_en || '').split(/\r?\n/)
  if (lines.length !== 3) return null
  const ip = /^Sign-in IP: ([0-9a-f:.]+)$/i.exec(lines[1])?.[1]
  if (
    !ip ||
    !lines[0].startsWith('Your account was accessed from a new IP address')
  ) {
    return null
  }
  return {
    title: t('New IP sign-in alert'),
    summary: t(lines[0]),
    ip,
    advice: t(lines[2]),
  }
}

export function formatShanghaiTime(value?: number) {
  const timestamp = Number(value || 0)
  if (!timestamp) return '-'
  const date = new Date(timestamp * 1000)
  if (Number.isNaN(date.getTime())) return '-'
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((acc, part) => {
      acc[part.type] = part.value
      return acc
    }, {})
  return `GMT+8 ${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}

export function messageListTime(value: number, now = Date.now() / 1000) {
  const stamp = formatShanghaiTime(value)
  if (stamp === '-') return stamp
  return stamp.slice(6, 16) === formatShanghaiTime(now).slice(6, 16)
    ? stamp.slice(17, 22)
    : stamp.slice(11, 16)
}

function stripInlinePublishTime(html: string) {
  return String(html || '')
    .replaceAll(/<br\s*\/?>/gi, '\n')
    .split('\n')
    .filter((line) => {
      const text = line
        .replaceAll(/<[^>]+>/g, '')
        .replaceAll('&nbsp;', ' ')
        .trim()
      if (!text) return false
      if (/GMT\+8/i.test(text) && /\d{1,2}:\d{2}:\d{2}/.test(text)) {
        return false
      }
      if (/Published\s+at\s*:/i.test(text)) return false
      if (/发布时间\s*[:：]/.test(text)) return false
      return true
    })
    .join('\n')
}

function stripSeparatorBlocks(html: string) {
  return String(html || '')
    .replaceAll(
      /<div\b[^>]*(?:height\s*:\s*1px|border-top\s*:\s*1px|background\s*:\s*#e5e7eb|max-width\s*:\s*88%)[^>]*>\s*<\/div>/gi,
      ''
    )
    .replaceAll(/<hr\b[^>]*>/gi, '')
}

function cleanContent(html: string) {
  return stripSeparatorBlocks(stripInlinePublishTime(html))
    .replace(/^\s*<article\b[^>]*>\s*/i, '')
    .replace(/\s*<\/article>\s*$/i, '')
    .replace(
      /^\s*(?:<div[^>]*>\s*)?<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>\s*(?:<\/div>)?/i,
      ''
    )
    .replaceAll(/text-align\s*:\s*center;?/gi, '')
}

const textEntities: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#34;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
}

export function plainText(html: string) {
  return cleanContent(html)
    .replaceAll(/<br\s*\/?>/gi, '\n')
    .replaceAll(/<\/p>/gi, '\n')
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll(
      /&(?:amp|lt|gt|quot|apos|#34|#39|nbsp);/g,
      (entity) => textEntities[entity]
    )
    .trim()
}

export function htmlFromText(text: string) {
  return String(text || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
    .replaceAll('\n', '<br>')
}

function escapeRegExp(value: string) {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function stripLeadingTitleBlock(html: string, title: string) {
  const source = String(html || '')
  const normalizedTitle = String(title || '').trim()
  if (!normalizedTitle) return source
  const escapedTitle = escapeRegExp(normalizedTitle)
  const patterns = [
    new RegExp(
      `^\\s*(?:<article[^>]*>\\s*)?(?:<div[^>]*>\\s*)?<h[1-6][^>]*>\\s*${escapedTitle}\\s*<\\/h[1-6]>\\s*(?:<\\/div>)?\\s*`,
      'i'
    ),
    new RegExp(
      `^\\s*(?:<article[^>]*>\\s*)?(?:<div[^>]*>\\s*)?<p[^>]*>\\s*${escapedTitle}\\s*<\\/p>\\s*(?:<\\/div>)?\\s*`,
      'i'
    ),
  ]
  let output = source
  for (const pattern of patterns) {
    if (pattern.test(output)) {
      output = output.replace(pattern, '')
      break
    }
  }
  return output
}

function normalizeTitleText(value: string) {
  return String(value || '')
    .replaceAll(/&nbsp;/gi, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .replace(/[\p{P}\p{S}]+$/u, '')
    .toLocaleLowerCase()
}

function stripRepeatedTitleLine(html: string, title: string) {
  const normalizedTitle = normalizeTitleText(title)
  if (!normalizedTitle) return html

  const lines = plainText(html)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (!lines.length || normalizeTitleText(lines[0]) !== normalizedTitle) {
    return html
  }

  const firstLine = lines[0]
  const escaped = escapeRegExp(firstLine)
  const htmlText = String(html)
  const prefixPatterns = [
    new RegExp(
      `^\\s*(?:<article[^>]*>\\s*)?(?:<div[^>]*>\\s*)?<p[^>]*>\\s*${escaped}\\s*<\\/p>\\s*(?:<\\/div>)?`,
      'i'
    ),
    new RegExp(
      `^\\s*(?:<article[^>]*>\\s*)?(?:<div[^>]*>\\s*)?<h[1-6][^>]*>\\s*${escaped}\\s*<\\/h[1-6]>\\s*(?:<\\/div>)?`,
      'i'
    ),
  ]
  let result = htmlText
  for (const pattern of prefixPatterns) {
    result = result.replace(pattern, '')
  }
  return result
}

export function historyList(value?: string) {
  try {
    const parsed = JSON.parse(value || '[]')
    return Array.isArray(parsed)
      ? parsed
          .map(Number)
          .filter((value) => Number.isFinite(value) && value > 0)
      : []
  } catch {
    return []
  }
}

export function displayParts(html: string, title = '') {
  const source = stripRepeatedTitleLine(
    stripLeadingTitleBlock(cleanContent(html), title),
    title
  )
  const paragraph = source.match(/<p[^>]*>([\s\S]*?)<\/p>/i)
  if (paragraph) {
    return {
      subtitle: plainText(paragraph[1]),
      body: stripSeparatorBlocks(source.replace(paragraph[0], '')),
    }
  }
  const lines = plainText(source)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length > 1 && lines[0].length <= 120) {
    return {
      subtitle: lines[0],
      body: htmlFromText(lines.slice(1).join('\n')),
    }
  }
  return { subtitle: '', body: stripSeparatorBlocks(source) }
}

export function draftFromMessage(message: SiteMessage): SiteMessageDraft {
  return {
    category: messageCategory(message),
    title_zh: message.title_zh || '',
    content_zh: plainText(message.content_zh || ''),
    title_en: message.title_en || '',
    content_en: plainText(message.content_en || ''),
  }
}

export function interpolateDisplayName(content: string, displayName: string) {
  if (!displayName) return content
  const escapedName = htmlFromText(displayName)
  return content.replaceAll(
    /\{\{(?:user)?name\}\}|示例用户|Example User/g,
    () => escapedName
  )
}

export function messageRef(item: SiteMessage) {
  return String(item.public_id || item.id)
}

export const categories = [
  'announcement',
  'feature',
  'billing',
  'security',
  'service',
] as const
export type MessageCategory = (typeof categories)[number]

export function messageCategory(item: SiteMessage): MessageCategory {
  const category = categories.find((value) => item.category === value)
  if (category) return category
  const title = [item.title_zh, item.title_en, item.source].join(' ')
  if (
    /security|password|sign.in|new device|安全|密码|登录|登入|设备/i.test(title)
  ) {
    return 'security'
  }
  if (
    /billing|invoice|payment|top.up|refund|账单|充值|扣费|到账|退款/i.test(
      title
    )
  ) {
    return 'billing'
  }
  if (
    /feature|released?|changelog|now supports?|新增|功能|上线|更新|已支持/i.test(
      title
    )
  ) {
    return 'feature'
  }
  if (/service|incident|outage|restored|服务|恢复|故障/i.test(title)) {
    return 'service'
  }
  return 'announcement'
}

const senderKeys = {
  announcement: 'Announcement center',
  feature: 'Product team',
  service: 'Technical support',
  billing: 'Billing center',
  security: 'Account security',
} as const

export function messageSenderKey(item: SiteMessage) {
  if (item.source === 'membership.purchase') return 'PRO membership'
  return senderKeys[messageCategory(item)]
}

// Only translate known automatic templates. Keep edited messages and unmatched
// historical orders intact, including any payment details in their original text.
export function subscriptionNotice(
  message: SiteMessage | undefined,
  t: (key: string, options?: Record<string, string>) => string
) {
  if (!message) return null
  const member = message.source === 'membership.purchase'
  if (!member && message.source !== 'subscription.purchase') return null
  const text = plainText(message.content_en || '')
  const template = member
    ? /^Your PRO membership is active on the (.+) plan\.(?: Wallet payment: (.+)\.)?$/
    : /^Your wallet subscription to (.+) is active\.(?: Wallet payment: (.+)\.)?$/
  const match = template.exec(text)
  if (!match) return null
  const [, plan, amount] = match
  return {
    title: member
      ? t('PRO membership activated')
      : t('Wallet subscription activated'),
    summary: member
      ? t('Your PRO membership is active on the {{plan}} plan.', { plan })
      : t('Your wallet subscription to {{plan}} is active.', { plan }),
    payment: amount
      ? t('Paid from your wallet balance: {{amount}}.', { amount })
      : '',
  }
}

export function matchesMessage(
  item: SiteMessage,
  unread: boolean,
  category: string,
  search: string
) {
  if (unread && item.is_read) return false
  if (category && category !== messageCategory(item)) return false
  const key = search.trim().toLocaleLowerCase()
  if (!key) return true
  return [
    item.title_zh,
    item.title_en,
    plainText(item.content_zh),
    plainText(item.content_en),
  ].some((text) => text?.toLocaleLowerCase().includes(key))
}
