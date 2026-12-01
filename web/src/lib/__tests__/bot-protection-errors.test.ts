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
import { AxiosError } from 'axios'
import i18next from 'i18next'
import { afterEach, describe, expect, it } from 'vitest'

import zh from '@/i18n/locales/zh.json'

import { AuthOperationError } from '../secure-verification'
import { getServerErrorMessage } from '../server-error-message'

afterEach(async () => {
  await i18next.changeLanguage('en')
  i18next.removeResourceBundle('zh', 'translation')
})

describe('bot protection error messages', () => {
  it('shows environment risk without accounts and preserves cooldown values through authentication error wrapping', async () => {
    i18next.addResourceBundle('zh', 'translation', zh.translation)
    await i18next.changeLanguage('zh')
    const error = new AxiosError('HTTP 403')
    error.response = {
      status: 403,
      statusText: 'Forbidden',
      headers: {},
      config: { headers: {} } as never,
      data: {
        code: 'BOT-403',
        accounts: ['a***@example.com'],
        retry_after: 86400,
      },
    }
    expect(getServerErrorMessage(AuthOperationError.from(error))).not.toContain(
      'a***@example.com'
    )
    expect(getServerErrorMessage(AuthOperationError.from(error))).toContain(
      '环境存在安全风险，请于 24 小时后重试。'
    )
    expect(
      getServerErrorMessage({ code: 'BOT-429', retry_after: 300 })
    ).toContain('300')
  })

  it.each([
    [undefined, 24],
    [3601, 2],
    [172800, 48],
    [Number.NaN, 24],
    [-1, 24],
  ])(
    'shows remaining risk cooldown for retry_after %s',
    (retryAfter, hours) => {
      expect(
        getServerErrorMessage({ code: 'BOT-403', retry_after: retryAfter })
      ).toBe(
        `Environment security risk detected. Please try again in ${hours} hours.`
      )
    }
  )

  it('does not reveal a differently coded underlying error hidden by a safe wrapper', () => {
    const error = new AuthOperationError('Safe message', 'SECURITY_TEST', {
      cause: { code: 'BOT-403', accounts: ['hidden@example.com'] },
    })
    expect(getServerErrorMessage(error)).toBe('Safe message')
  })
})
