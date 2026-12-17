/*
Copyright (C) 2023-2026 QuantumNous
*/
import { expect, test, vi } from 'vitest'

import { collectInboxItems } from '../inbox-pages'

test('page collection includes later matches and stops on an empty or null page from older servers', async () => {
  const fetchPage = vi.fn(async (page: number) => ({
    items: [[1, 2], [3]][page - 1] ?? null,
    total: 4,
  }))
  const items = await collectInboxItems(fetchPage, new AbortController().signal)
  expect(items).toEqual([1, 2, 3])
  expect(fetchPage).toHaveBeenCalledTimes(3)
})

test('changing filters cancels a partial list before it can replace the next query', async () => {
  const controller = new AbortController()
  const load = vi.fn(async () => {
    controller.abort()
    return { items: [1, 2], total: 2 }
  })
  await expect(
    collectInboxItems(load, controller.signal)
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(load).toHaveBeenCalledTimes(1)
})
