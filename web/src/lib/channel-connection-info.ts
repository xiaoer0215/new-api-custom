/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
export const CHANNEL_CONNECTION_INFO_TYPE = 'newapi_channel_conn'

export type ChannelConnectionInfo = {
  key: string
  url: string
  name?: string
}

const MAX_CONNECTION_INFO_LENGTH = 8192
const COMPOUND_PUBLIC_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'co.nz',
  'org.nz',
  'net.nz',
  'com.cn',
  'net.cn',
  'org.cn',
  'gov.cn',
  'com.hk',
  'org.hk',
  'com.tw',
  'org.tw',
  'co.jp',
  'ne.jp',
  'or.jp',
  'co.kr',
  'or.kr',
  'com.sg',
  'com.br',
  'com.mx',
  'co.in',
  'firm.in',
  'net.in',
  'org.in',
  'co.za',
  'com.tr',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function normalizeConnectionUrl(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`
  try {
    const url = new URL(candidate)
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null
    }
    return url.href.replace(/\/$/, '')
  } catch {
    return null
  }
}

function normalizeName(value: string): string | undefined {
  const trimmed = value.trim()
  const unquoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1).trim()
      : trimmed
  if (!unquoted) return undefined
  return unquoted.length <= 128 ? unquoted : undefined
}

export function inferChannelNameFromUrl(value: string): string {
  const normalized = normalizeConnectionUrl(value)
  if (!normalized) return ''

  const host = new URL(normalized).hostname.toLowerCase().replace(/\.$/, '')
  if (
    !host ||
    host === 'localhost' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(':')
  ) {
    return ''
  }

  const labels = host
    .replace(/^www\./, '')
    .split('.')
    .filter(Boolean)
  if (labels.length < 2) return ''

  let suffixLength = 1
  if (
    labels.length >= 3 &&
    COMPOUND_PUBLIC_SUFFIXES.has(labels.slice(-2).join('.'))
  ) {
    suffixLength = 2
  }
  return labels.at(-(suffixLength + 1)) || ''
}

export function encodeChannelConnectionInfo(
  key: string,
  url: string,
  name?: string
): string {
  return JSON.stringify({
    _type: CHANNEL_CONNECTION_INFO_TYPE,
    key,
    url,
    ...(name?.trim() ? { name: name.trim() } : {}),
  })
}

export function parseChannelConnectionInfo(
  text: string | null | undefined
): ChannelConnectionInfo | null {
  if (
    !text ||
    typeof text !== 'string' ||
    text.length > MAX_CONNECTION_INFO_LENGTH
  ) {
    return null
  }

  const trimmed = text.trim()
  if (!trimmed) return null

  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (
      isRecord(parsed) &&
      parsed._type === CHANNEL_CONNECTION_INFO_TYPE &&
      typeof parsed.key === 'string' &&
      typeof parsed.url === 'string'
    ) {
      const key = parsed.key.trim().replace(/^Bearer\s+/i, '')
      const url = normalizeConnectionUrl(parsed.url)
      const name =
        typeof parsed.name === 'string' ? normalizeName(parsed.name) : undefined
      if (key && key.length <= 4096 && url) {
        return { key, url, ...(name ? { name } : {}) }
      }
      return null
    }
  } catch {
    // Plain text connection lines are parsed below.
  }

  const parts = trimmed.split(/\s+/)
  const rawUrl = parts.shift() || ''
  let key = parts.shift() || ''
  if (/^bearer$/i.test(key)) key = parts.shift() || ''
  key = key.replace(/^Bearer\s+/i, '')
  const name = normalizeName(parts.join(' '))
  const url = normalizeConnectionUrl(rawUrl)
  if (!key || key.length > 4096 || !url) return null
  if (parts.length > 0 && !name) return null
  return { key, url, ...(name ? { name } : {}) }
}
