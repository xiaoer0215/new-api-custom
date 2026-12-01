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
import { describe, expect, test } from 'vitest'

import {
  encodeChannelConnectionInfo,
  inferChannelNameFromUrl,
  parseChannelConnectionInfo,
} from '@/lib/channel-connection-info'

describe('channel quick-add connection info', () => {
  test('infers the registrable site label across common and uncommon TLDs', () => {
    expect(inferChannelNameFromUrl('www.baidu.com')).toBe('baidu')
    expect(inferChannelNameFromUrl('https://www.uocode.ai')).toBe('uocode')
    expect(inferChannelNameFromUrl('api.uocode.si')).toBe('uocode')
    expect(inferChannelNameFromUrl('https://www.example.co.uk')).toBe('example')
  })

  test('parses website and token with a supplied multiword channel name', () => {
    expect(
      parseChannelConnectionInfo(
        'https://www.uocode.com sk-example-token UoCode Preferred'
      )
    ).toEqual({
      key: 'sk-example-token',
      url: 'https://www.uocode.com',
      name: 'UoCode Preferred',
    })
  })

  test('adds HTTPS and leaves channel name unset when it should be inferred', () => {
    expect(parseChannelConnectionInfo('www.baidu.com key-123')).toEqual({
      key: 'key-123',
      url: 'https://www.baidu.com',
    })
  })

  test('preserves compatibility with JSON connection info and optional names', () => {
    expect(
      parseChannelConnectionInfo(
        encodeChannelConnectionInfo(
          'Bearer key-123',
          'https://uocode.com',
          'UoCode'
        )
      )
    ).toEqual({
      key: 'key-123',
      url: 'https://uocode.com',
      name: 'UoCode',
    })
    expect(
      parseChannelConnectionInfo(
        JSON.stringify({
          _type: 'newapi_channel_conn',
          key: 'key-123',
          url: 'https://uocode.com',
        })
      )
    ).toEqual({ key: 'key-123', url: 'https://uocode.com' })
  })

  test('rejects missing credentials and URLs containing query data', () => {
    expect(parseChannelConnectionInfo('https://uocode.com')).toBeNull()
    expect(
      parseChannelConnectionInfo('https://uocode.com?token=secret key-123')
    ).toBeNull()
  })
})
