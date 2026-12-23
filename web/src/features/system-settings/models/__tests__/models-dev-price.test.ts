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
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { fetchUpstreamRatios } from '../../api'
import type { ModelsDevCost, UpstreamRatiosResponse } from '../../types'
import {
  fetchModelsDevPrice,
  fillModelsDevExpression,
} from '../models-dev-price'

vi.mock('../../api', () => ({ fetchUpstreamRatios: vi.fn() }))

const mockedFetchUpstreamRatios = vi.mocked(fetchUpstreamRatios)

function responseWithCost(cost?: ModelsDevCost): UpstreamRatiosResponse {
  return {
    success: true,
    message: '',
    data: {
      differences: {},
      prices: {},
      test_results: [{ name: 'models.dev 价格预设', status: 'success' }],
      models_dev_cost: cost,
      models_dev_model: 'gpt-6.1-terra',
      models_dev_provider: 'openai',
    },
  }
}

beforeEach(() => {
  mockedFetchUpstreamRatios.mockReset()
})

describe('models.dev source prices', () => {
  test('keeps the fetched source price and context tiers when prices include tiers', async () => {
    const cost: ModelsDevCost = {
      input: 1,
      output: 5,
      cache_read: 0.05,
      cache_write: 1.25,
      tiers: [
        {
          input: 2,
          output: 7.5,
          cache_read: 0.1,
          cache_write: 2.5,
          tier: { type: 'context', size: 272000 },
        },
      ],
    }
    mockedFetchUpstreamRatios.mockResolvedValue(responseWithCost(cost))

    await expect(fetchModelsDevPrice('gpt-6.1-terra')).resolves.toEqual({
      cost,
      source: 'openai / gpt-6.1-terra',
    })
  })

  test('fills base and context prices without rounding source amounts', () => {
    const expression = 'tier("base", p * 9 + c * 20)'
    const cost: ModelsDevCost = {
      input: 0.1557,
      output: 0.7784,
      cache_read: 0.0156,
      cache_write: 0.1557,
      tiers: [
        {
          input: 0.3114,
          output: 1.557,
          cache_read: 0,
          cache_write: 0.3114,
          tier: { type: 'context', size: 272000 },
        },
      ],
    }

    expect(fillModelsDevExpression(expression, cost)).toBe(
      'len <= 272000 ? tier("base", p * 0.1557 + c * 0.7784 + cr * 0.0156 + cc * 0.1557) : tier("context_over_272000", p * 0.3114 + c * 1.557 + cr * 0 + cc * 0.3114)'
    )
  })

  test('orders multiple context tiers and omits unsupported source fields', () => {
    const cost: ModelsDevCost = {
      input: 1,
      output: 5,
      tiers: [
        {
          input: 3,
          output: 15,
          tier: { type: 'context', size: 500000 },
        },
        {
          input: 2,
          output: 7.5,
          tier: { type: 'context', size: 272000 },
        },
      ],
    }

    expect(fillModelsDevExpression('tier("base", p * 5)', cost)).toBe(
      'len <= 272000 ? tier("base", p * 1 + c * 5) : len <= 500000 ? tier("context_over_272000", p * 2 + c * 7.5) : tier("context_over_500000", p * 3 + c * 15)'
    )
  })

  test('replaces existing context tiers with a base price when the source has no tiers', () => {
    const existing =
      'len <= 32000 ? tier("short", p * 2 + c * 6) : len <= 128000 ? tier("mid", p * 3 + c * 9) : tier("long", p * 4 + c * 12)'

    expect(
      fillModelsDevExpression(existing, {
        input: 0.75,
        output: 4.5,
        cache_read: 0.075,
      })
    ).toBe('tier("base", p * 0.75 + c * 4.5 + cr * 0.075)')
  })

  test('refuses source tiers when the current expression includes image pricing', () => {
    expect(
      fillModelsDevExpression('tier("base", p * 2 + img * 3)', {
        input: 1,
        output: 5,
        tiers: [
          {
            input: 2,
            output: 7.5,
            tier: { type: 'context', size: 272000 },
          },
        ],
      })
    ).toBeNull()
  })

  test('refuses source tiers when the current expression has request-based pricing', () => {
    expect(
      fillModelsDevExpression(
        'param("service_tier") == "priority" ? tier("priority", p * 3 + c * 9) : tier("base", p * 2 + c * 6)',
        {
          input: 1,
          output: 5,
          tiers: [
            {
              input: 2,
              output: 7.5,
              tier: { type: 'context', size: 272000 },
            },
          ],
        }
      )
    ).toBeNull()
  })

  test('refuses unsupported conditions even when their branches have token prices', () => {
    expect(
      fillModelsDevExpression(
        'c < 200 ? tier("short", p * 1 + c * 2) : tier("long", p * 2 + c * 5)',
        {
          input: 1,
          output: 5,
          tiers: [
            {
              input: 2,
              output: 7.5,
              tier: { type: 'context', size: 272000 },
            },
          ],
        }
      )
    ).toBeNull()
  })

  test('returns no replacement when source has no reliable base input price', () => {
    expect(
      fillModelsDevExpression('tier("base", p * 4)', {
        input: undefined,
      } as unknown as ModelsDevCost)
    ).toBeNull()
  })

  test('removes absent source prices while keeping explicitly free cache fields', () => {
    expect(
      fillModelsDevExpression(
        'tier("base", p * 4 + c * 8 + cr * 1 + cc * 2 + cc1h * 3)',
        { input: 0.75, output: 4.5, cache_read: 0 }
      )
    ).toBe('tier("base", p * 0.75 + c * 4.5 + cr * 0)')
  })

  test('keeps the current expression when the models.dev response has no cost', async () => {
    mockedFetchUpstreamRatios.mockResolvedValue(responseWithCost())

    await expect(fetchModelsDevPrice('gpt-6.1-terra')).resolves.toBeNull()
  })
})
