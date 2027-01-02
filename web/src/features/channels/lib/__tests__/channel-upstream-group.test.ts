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
import assert from 'node:assert/strict'

import { describe, test } from 'vitest'

import type { Channel } from '../../types'
import {
  DEFAULT_CHANNEL_UPSTREAM_KEY,
  groupChannelsByUpstream,
  normalizeChannelUpstream,
} from '../channel-upstream-group'
import { isUpstreamAggregateRow } from '../channel-utils'

function channel(
  id: number,
  baseUrl: string | null,
  status: number
): Channel {
  return {
    id,
    base_url: baseUrl,
    status,
  } as Channel
}

describe('channel upstream grouping', () => {
  test('normalizes hosts, default ports, and invalid URLs safely', () => {
    assert.equal(
      normalizeChannelUpstream('HTTPS://API.Example.com:443/v1?token=x'),
      'api.example.com'
    )
    assert.equal(
      normalizeChannelUpstream('https://api.example.com:8443/v1'),
      'api.example.com:8443'
    )
    assert.equal(normalizeChannelUpstream(''), DEFAULT_CHANNEL_UPSTREAM_KEY)
    assert.equal(
      normalizeChannelUpstream('not a URL'),
      DEFAULT_CHANNEL_UPSTREAM_KEY
    )
  })

  test('groups by upstream and places the default group last', () => {
    const rows = groupChannelsByUpstream([
      channel(1, 'https://api.example.com/v1', 1),
      channel(2, 'https://API.EXAMPLE.COM/v2', 0),
      channel(3, null, 1),
      channel(4, 'https://other.example.com', 0),
    ])

    assert.equal(rows.length, 3)
    assert.ok(isUpstreamAggregateRow(rows[0]))
    assert.equal(rows[0].upstreamHost, 'api.example.com')
    assert.equal(rows[0].children.length, 2)
    assert.equal(rows[0].aggregateEnabledCount, 1)
    assert.equal(rows[0].aggregateDisabledCount, 1)
    assert.ok(isUpstreamAggregateRow(rows[2]))
    assert.equal(rows[2].upstreamHost, DEFAULT_CHANNEL_UPSTREAM_KEY)
  })
})
