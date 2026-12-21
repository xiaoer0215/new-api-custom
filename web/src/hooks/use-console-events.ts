/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useStatus } from '@/hooks/use-status'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

const affected = {
  balance: ['balance-profile', 'wallet'],
  subscriptions: ['balance-subscriptions', 'usage-log-billing-source'],
  messages: ['site-message'],
  tickets: ['ticket'],
  'ticket-unread': ['ticket-unread'],
  packets: ['red-packets'],
  compensation: ['compensation-benefits', 'user-groups', 'group-quality'],
  'group-quality': ['group-quality'],
  keys: ['keys'],
} as const

// Invalidation is deferred for hidden pages, including data that was already
// cached when the tab went into the background.
export function watchConsoleChanges(client: QueryClient, userId: number) {
  const pending = new Map<string, number>()
  const abort = new AbortController()
  const signal = abort.signal
  let retry: number | undefined
  let flushTimer: number | undefined
  let attempts = 0

  const flush = () => {
    window.clearTimeout(flushTimer)
    flushTimer = undefined
    if (document.hidden || signal.aborted) return
    for (const [key, received] of pending) {
      const unreadOnly = key === 'ticket-unread'
      if (unreadOnly && pending.has('ticket')) continue
      void client.invalidateQueries(
        {
          queryKey: [unreadOnly ? 'ticket' : key],
          predicate: (query) => {
            const group = query.queryKey[1]
            if (unreadOnly && group !== 'summary' && group !== 'list') {
              return false
            }
            if (key === 'red-packets' && group !== 'active') return false
            if (key === 'ticket' && group === 'recipients') return false
            // A mutation in this tab may already have refreshed its data.
            return query.state.dataUpdatedAt <= received
          },
        },
        { cancelRefetch: false }
      )
    }
    pending.clear()
  }

  const receive = (value: unknown) => {
    if (typeof value !== 'string' || signal.aborted) return
    // A site theme update is independent of account resync and sign-out.
    let keys: readonly string[]
    if (value === 'appearance') keys = ['status']
    else if (value === 'resync') keys = Object.values(affected).flat()
    else if (Object.hasOwn(affected, value)) {
      keys = affected[value as keyof typeof affected]
    } else return

    for (const key of keys) pending.set(key, Date.now())
    if (!document.hidden && flushTimer === undefined) {
      flushTimer = window.setTimeout(flush, 180)
    }
  }

  // Only same-origin tabs of this user share invalidation names. Authentication
  // and all reads still go through each tab's own session.
  const streamName = `console-events-v1-${userId}`
  const channel =
    typeof BroadcastChannel === 'function' && navigator.locks
      ? new BroadcastChannel(streamName)
      : null
  channel?.addEventListener('message', (event) => receive(event.data))
  const dispatch = (value: string) => {
    if (signal.aborted) return
    receive(value)
    channel?.postMessage(value)
  }

  const connect = async () => {
    if (signal.aborted) return
    let renew = false
    try {
      const response = await api.get<ReadableStream<Uint8Array>>(
        '/api/user/self/events',
        {
          adapter: 'fetch',
          responseType: 'stream',
          headers: { Accept: 'text/event-stream' },
          disableDuplicate: true,
          skipErrorHandler: true,
          signal,
        }
      )
      if (
        !String(response.headers['content-type'] ?? '').includes(
          'text/event-stream'
        )
      ) {
        await response.data.cancel()
        return
      }
      const reader = response.data.getReader()
      const decoder = new TextDecoder()
      const cancel = () => {
        void reader.cancel().catch(() => {})
      }
      signal.addEventListener('abort', cancel, { once: true })
      let buffer = ''
      try {
        while (!signal.aborted) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''
          for (const line of lines) {
            if (!line.startsWith('data:')) continue
            const data = line.slice(5).trim()
            if (data === 'ready') {
              if (attempts > 0) dispatch('resync')
              attempts = 0
            } else if (data === 'renew') {
              renew = true
            } else {
              dispatch(data)
            }
          }
        }
      } finally {
        signal.removeEventListener('abort', cancel)
        reader.releaseLock()
      }
    } catch {
      // Network outages are recovered with backoff and a single catch-up.
      if (signal.aborted) return
    }
    if (signal.aborted) return
    if (renew) {
      retry = window.setTimeout(connect, 0)
      return
    }
    const backoff = Math.min(60_000, 1_000 * 2 ** Math.min(6, attempts++))
    retry = window.setTimeout(connect, backoff + Math.random() * 1000)
  }

  if (channel) {
    void navigator.locks
      .request(streamName, { signal }, async () => {
        if (signal.aborted) return
        void connect()
        await new Promise<void>((resolve) =>
          signal.addEventListener('abort', () => resolve(), { once: true })
        )
      })
      .catch(() => {
        if (!signal.aborted) void connect()
      })
  } else {
    void connect()
  }
  document.addEventListener('visibilitychange', flush)
  return () => {
    abort.abort()
    channel?.close()
    window.clearTimeout(retry)
    window.clearTimeout(flushTimer)
    document.removeEventListener('visibilitychange', flush)
    // Public routes don't listen to account events. Mark cached account data
    // stale without fetching it until the user comes back to the console.
    const topics = new Set<string>(Object.values(affected).flat())
    void client.invalidateQueries({
      refetchType: 'none',
      predicate: (query) => topics.has(String(query.queryKey[0])),
    })
  }
}

export function useConsoleEvents() {
  const client = useQueryClient()
  const userId = useAuthStore((s) => s.auth.user?.id)
  const sid = useAuthStore((s) => s.auth.session?.sid)
  const { status } = useStatus()
  const enabled = status?.console_events_enabled === true
  useEffect(() => {
    if (enabled && userId && sid) return watchConsoleChanges(client, userId)
  }, [client, enabled, userId, sid])
}
