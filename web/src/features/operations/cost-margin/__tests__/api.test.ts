import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchLedger } from '../api'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ api: { get } }))

describe('cost report pages', () => {
  beforeEach(() => {
    get.mockReset()
  })
  it('continues past a page containing only filtered channel tests', async () => {
    const signal = new AbortController().signal
    const call = {
      id: 19,
      created_at: 162,
      user_id: 4,
      channel_id: 2,
      channel_name: 'Channel',
      model: 'api',
      group: 'default',
      price: 1,
      cost: null,
      commission: null,
      source: 'unknown',
      portions: null,
    }
    get
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: { items: [], earliest: 120, has_more: true, next_id: 20 },
        },
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: { items: [call], earliest: 120, has_more: false },
        },
      })
    const ledger = await fetchLedger(150, 200, signal)
    expect(ledger.items).toEqual([{ ...call, portions: [] }])
    expect(get).toHaveBeenLastCalledWith('/api/channel/cost-margin', {
      params: { start: 150, end: 200, before_id: 20 },
      signal,
      disableDuplicate: true,
    })
  })
  it('rejects a repeated cursor instead of requesting the same page indefinitely', async () => {
    get.mockResolvedValue({
      data: {
        success: true,
        data: { items: [], earliest: 0, has_more: true, next_id: 2 },
      },
    })
    await expect(
      fetchLedger(1, 2, new AbortController().signal)
    ).rejects.toThrow('Invalid cost report cursor')
  })
})
