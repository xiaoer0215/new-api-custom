/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { Channel } from '../types'
import type { ChannelAggregateRow, UpstreamRow } from './channel-utils'

export const DEFAULT_CHANNEL_UPSTREAM_KEY = '__default__'

/**
 * Return a safe, comparable upstream identity for a channel base URL.
 *
 * Only the hostname and a non-default port are exposed. Credentials, paths,
 * query parameters, and fragments are intentionally discarded before the
 * value reaches the UI.
 */
export function normalizeChannelUpstream(
  baseUrl: string | null | undefined
): string {
  const raw = baseUrl?.trim()
  if (!raw) return DEFAULT_CHANNEL_UPSTREAM_KEY

  try {
    const candidate = raw.includes('://') ? raw : `https://${raw}`
    const parsed = new URL(candidate)
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '')
    if (!hostname) return DEFAULT_CHANNEL_UPSTREAM_KEY

    const isDefaultPort =
      !parsed.port ||
      (parsed.protocol === 'https:' && parsed.port === '443') ||
      (parsed.protocol === 'http:' && parsed.port === '80')
    return isDefaultPort ? hostname : `${hostname}:${parsed.port}`
  } catch {
    return DEFAULT_CHANNEL_UPSTREAM_KEY
  }
}

export type ChannelUpstreamGroup = {
  key: string
  channels: Channel[]
  enabledCount: number
  disabledCount: number
}

function createUpstreamRow(group: ChannelUpstreamGroup): UpstreamRow {
  const first = group.channels[0]
  const totalUsedQuota = group.channels.reduce(
    (sum, channel) => sum + (channel.used_quota || 0),
    0
  )
  const averageResponseTime =
    group.channels.reduce(
      (sum, channel) => sum + (channel.response_time || 0),
      0
    ) / group.channels.length

  return {
    ...first,
    id: `upstream:${group.key}` as unknown as number,
    key: group.key,
    name: group.key,
    type: 0,
    status: group.enabledCount > 0 ? 1 : 0,
    group: '',
    base_url: null,
    used_quota: totalUsedQuota,
    response_time: averageResponseTime,
    priority: null,
    weight: null,
    balance: 0,
    test_time: 0,
    created_time: 0,
    balance_updated_time: 0,
    models: '',
    children: group.channels,
    aggregateType: 'upstream',
    aggregateKey: group.key,
    upstreamHost: group.key,
    aggregateEnabledCount: group.enabledCount,
    aggregateDisabledCount: group.disabledCount,
  }
}

/**
 * Group the currently loaded channel page by upstream host.
 * Custom upstreams are ordered by channel count, then hostname. The default
 * group is always placed last so configured upstreams are easy to scan.
 */
export function groupChannelsByUpstream(
  channels: Channel[]
): (Channel | UpstreamRow)[] {
  const groups = new Map<string, Channel[]>()
  for (const channel of channels) {
    const key = normalizeChannelUpstream(channel.base_url)
    const existing = groups.get(key)
    if (existing) {
      existing.push(channel)
    } else {
      groups.set(key, [channel])
    }
  }

  const entries: ChannelUpstreamGroup[] = Array.from(groups, ([key, items]) => ({
    key,
    channels: items,
    enabledCount: items.filter((channel) => channel.status === 1).length,
    disabledCount: items.filter((channel) => channel.status !== 1).length,
  }))

  entries.sort((a, b) => {
    if (a.key === DEFAULT_CHANNEL_UPSTREAM_KEY) return 1
    if (b.key === DEFAULT_CHANNEL_UPSTREAM_KEY) return -1
    return b.channels.length - a.channels.length || a.key.localeCompare(b.key)
  })

  return entries.map(createUpstreamRow)
}

export function isUpstreamGroupRow(
  row: Channel | ChannelAggregateRow
): row is UpstreamRow {
  return (
    'aggregateType' in row &&
    row.aggregateType === 'upstream' &&
    Array.isArray(row.children)
  )
}
