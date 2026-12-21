/*
Copyright (C) 2023-2026 QuantumNous
*/
import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { watchConsoleChanges } from '../use-console-events'

const encoder = new TextEncoder()
let cleanup: () => void
let client: QueryClient
let stream: ReadableStreamDefaultController<Uint8Array>
let hidden = false
let cancelled = false

beforeEach(async () => {
  vi.useFakeTimers()
  vi.stubGlobal('BroadcastChannel', undefined)
  hidden = false
  cancelled = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  vi.spyOn(api, 'get').mockImplementation(async () => ({
    data: new ReadableStream<Uint8Array>({
      start(controller) {
        stream = controller
        controller.enqueue(encoder.encode('event:change\ndata:ready\n\n'))
      },
      cancel() {
        cancelled = true
      },
    }),
    headers: { 'content-type': 'text/event-stream; charset=utf-8' },
    status: 200,
    statusText: 'OK',
    config: { headers: {} },
  }))
  client = new QueryClient()
  for (const key of [
    ['keys', 17],
    ['balance-profile', 17],
    ['balance-subscriptions', 17],
    ['ticket', 'summary'],
    ['ticket', 'detail'],
    ['red-packets', 'active'],
    ['red-packets', 'user-groups'],
    ['status'],
  ]) {
    client.setQueryData(key, 1)
  }
  vi.spyOn(client, 'invalidateQueries')
  cleanup = watchConsoleChanges(client, 17)
  await vi.advanceTimersByTimeAsync(500)
})

afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('does no business reads on ready, keepalive, or routine session renewal', async () => {
  stream.enqueue(encoder.encode(': keepalive\n\ndata:renew\n\n'))
  stream.close()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(client.invalidateQueries).not.toHaveBeenCalled()
  cleanup()
  expect(cancelled).toBe(true)
  expect(client.getQueryState(['balance-profile', 17])?.isInvalidated).toBe(
    true
  )
  expect(client.getQueryState(['status'])?.isInvalidated).toBe(false)
})

it('coalesces split events, ignores unknown topics and updates only affected caches', async () => {
  stream.enqueue(encoder.encode('data:ke'))
  stream.enqueue(
    encoder.encode(
      'ys\n\ndata:keys\n\ndata:other\n\ndata:ticket-unread\n\ndata:packets\n\n'
    )
  )
  await vi.advanceTimersByTimeAsync(300)
  expect(client.invalidateQueries).toHaveBeenCalledTimes(3)
  expect(client.getQueryState(['keys', 17])?.isInvalidated).toBe(true)
  expect(client.getQueryState(['ticket', 'summary'])?.isInvalidated).toBe(true)
  expect(client.getQueryState(['ticket', 'detail'])?.isInvalidated).toBe(false)
  expect(client.getQueryState(['red-packets', 'active'])?.isInvalidated).toBe(
    true
  )
  expect(
    client.getQueryState(['red-packets', 'user-groups'])?.isInvalidated
  ).toBe(false)
  expect(client.getQueryState(['balance-profile', 17])?.isInvalidated).toBe(
    false
  )
})

it('coalesces quality updates and leaves unrelated data and immutable samples alone', async () => {
  const snapshot = ['group-quality', 17, 'zh']
  const sample = ['group-quality-svg', 17, 'default', 5]
  client.setQueryData(snapshot, 1)
  client.setQueryData(sample, 1)
  stream.enqueue(encoder.encode('data:group-quality\n\ndata:group-quality\n\n'))
  await vi.advanceTimersByTimeAsync(300)
  expect(client.invalidateQueries).toHaveBeenCalledTimes(1)
  expect(client.getQueryState(snapshot)?.isInvalidated).toBe(true)
  expect(client.getQueryState(sample)?.isInvalidated).toBe(false)
})

it('refreshes the shared site status once when the theme and radius change together', async () => {
  stream.enqueue(encoder.encode('data:appearance\n\ndata:appearance\n\n'))
  await vi.advanceTimersByTimeAsync(300)
  expect(client.invalidateQueries).toHaveBeenCalledTimes(1)
  expect(client.getQueryState(['status'])?.isInvalidated).toBe(true)
  expect(client.getQueryState(['balance-profile', 17])?.isInvalidated).toBe(
    false
  )
})

it('holds hidden events until visible and skips a newer local read', async () => {
  hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  stream.enqueue(encoder.encode('data:balance\n\ndata:keys\n\n'))
  await vi.advanceTimersByTimeAsync(90_000)
  expect(client.invalidateQueries).not.toHaveBeenCalled()
  client.setQueryData(['keys', 17], 2)
  hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  expect(client.getQueryState(['balance-profile', 17])?.isInvalidated).toBe(
    true
  )
  expect(
    client.getQueryState(['balance-subscriptions', 17])?.isInvalidated
  ).toBe(false)
  expect(client.getQueryState(['keys', 17])?.isInvalidated).toBe(false)
})

it('catches up once after a network interruption without refreshing unrelated public data', async () => {
  stream.error(new Error('offline'))
  await vi.advanceTimersByTimeAsync(3000)
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(client.getQueryState(['balance-profile', 17])?.isInvalidated).toBe(
    true
  )
  expect(client.getQueryState(['keys', 17])?.isInvalidated).toBe(true)
  expect(client.getQueryState(['status'])?.isInvalidated).toBe(false)
})
