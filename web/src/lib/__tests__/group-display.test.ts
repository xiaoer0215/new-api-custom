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
import assert from 'node:assert/strict'

import { describe, test } from 'vitest'

import { getGroupDisplayName } from '../group-display.ts'

describe('getGroupDisplayName', () => {
  const displayName = {
    en: 'VIP',
    zh_tw: '貴賓',
  }

  test('shows the configured Chinese name for Chinese locales', () => {
    assert.equal(getGroupDisplayName('vip', displayName, 'zh-CN'), '貴賓')
    assert.equal(getGroupDisplayName('vip', displayName, 'zh-TW'), '貴賓')
  })

  test('shows the English name for non-Chinese locales', () => {
    assert.equal(getGroupDisplayName('vip', displayName, 'en'), 'VIP')
    assert.equal(getGroupDisplayName('vip', displayName, 'fr'), 'VIP')
  })

  test('keeps the real group key as the fallback', () => {
    assert.equal(getGroupDisplayName('vip', undefined, 'en'), 'vip')
  })
})
