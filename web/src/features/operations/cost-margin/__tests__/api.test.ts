import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchLedger, type Ledger } from '../api'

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
      timeout: 30_000,
    })
  })
  it('publishes the first page, periodic progress, and the final ledger', async () => {
    const signal = new AbortController().signal
    const first = {
      id: 21,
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
    const responses = Array.from({ length: 6 }, (_, index) => ({
      data: {
        success: true,
        data: {
          items: [{ ...first, id: 21 - index }],
          earliest: 120,
          has_more: index < 5,
          ...(index < 5 ? { next_id: 20 - index } : {}),
        },
      },
    }))
    for (const response of responses) get.mockResolvedValueOnce(response)
    const pages: Ledger[] = []
    const ledger = await fetchLedger(150, 200, signal, (page) =>
      pages.push(page)
    )
    expect(pages.map((page) => page.pagesLoaded)).toEqual([1, 5, 6])
    expect(pages.map((page) => page.items.length)).toEqual([1, 5, 6])
    expect(pages[0].items).toHaveLength(1)
    expect(ledger).toEqual(pages[2])
    expect(get).toHaveBeenNthCalledWith(1, '/api/channel/cost-margin', {
      params: { start: 150, end: 200, before_id: undefined },
      signal,
      disableDuplicate: true,
      timeout: 30_000,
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
