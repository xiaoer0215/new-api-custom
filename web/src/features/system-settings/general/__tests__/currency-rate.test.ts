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
import { describe, expect, it } from 'vitest'

import { resolveUSDToCNYRate } from '../currency-rate'

describe('USD to CNY rate display', () => {
  it('shows the effective realtime rate when automatic exchange rates are enabled', () => {
    expect(resolveUSDToCNYRate(true, 6.9, 7.3)).toBe(6.9)
  })

  it('falls back to the manual rate when the realtime quote is unavailable', () => {
    expect(resolveUSDToCNYRate(true, undefined, 7.3)).toBe(7.3)
    expect(resolveUSDToCNYRate(true, 0, 7.3)).toBe(7.3)
  })

  it('keeps the manual rate when automatic exchange rates are disabled', () => {
    expect(resolveUSDToCNYRate(false, 6.9, 7.3)).toBe(7.3)
  })
})
