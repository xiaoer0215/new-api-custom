/*
Copyright (C) 2023-2026 QuantumNous
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '@/stores/auth-store'

import { getMailBroadcastProgress, sendMailBroadcast } from '../api'
import { useMailBroadcast } from '../use-mail-broadcast'

vi.mock('../api', () => ({
  getMailBroadcastProgress: vi.fn(),
  sendMailBroadcast: vi.fn(),
}))

const payload = {
  mode: 'ids',
  ids_text: '32',
  subject: 'Private subject',
  content: 'Private message',
  is_html: false,
  send_email: true,
  send_site_message: false,
}
const totals = {
  matched: 1,
  processed: 1,
  sent: 1,
  skipped: 0,
  site_message_sent: 0,
  failed: 0,
}

function mountBroadcast() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })
  return renderHook(useMailBroadcast, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
}

beforeEach(() => {
  useAuthStore
    .getState()
    .auth.setUser({ id: 7, username: 'operator', role: 10 })
  vi.resetAllMocks()
})

afterEach(() => {
  useAuthStore.getState().auth.reset('complete')
  sessionStorage.clear()
})

it('recovers an accepted request after a gateway timeout without resending it', async () => {
  vi.mocked(sendMailBroadcast).mockRejectedValueOnce(new Error('524'))
  vi.mocked(getMailBroadcastProgress).mockImplementationOnce(async (id) => ({
    ...totals,
    status: 'succeeded',
    request_id: id,
  }))
  const view = mountBroadcast()
  act(() => {
    view.result.current.send(payload)
    view.result.current.send(payload)
  })
  await waitFor(() => expect(view.result.current.result?.sent).toBe(1))
  expect(sendMailBroadcast).toHaveBeenCalledOnce()
  const id = vi.mocked(sendMailBroadcast).mock.calls[0][0].request_id
  expect(id).toMatch(/^[a-f0-9]{32}$/)
  expect(getMailBroadcastProgress).toHaveBeenCalledWith(id, expect.anything())
  expect(view.result.current.busy).toBe(false)
  expect(JSON.stringify(sessionStorage)).not.toContain(id)
  view.unmount()
})

it('remembers only the task id and restores the pending job for the same account', async () => {
  vi.mocked(sendMailBroadcast).mockImplementationOnce(
    async ({ request_id }) => ({
      success: true,
      data: { ...totals, processed: 0, sent: 0, status: 'pending', request_id },
    })
  )
  const first = mountBroadcast()
  act(() => first.result.current.send(payload))
  await waitFor(() =>
    expect(first.result.current.result?.status).toBe('pending')
  )
  const id = vi.mocked(sendMailBroadcast).mock.calls[0][0].request_id
  const storage = JSON.stringify(sessionStorage)
  expect(storage).toContain(id)
  expect(storage).not.toContain('Private')
  first.unmount()

  useAuthStore.getState().auth.setUser({ id: 9, username: 'other', role: 10 })
  const other = mountBroadcast()
  expect(other.result.current.busy).toBe(false)
  expect(getMailBroadcastProgress).not.toHaveBeenCalled()
  other.unmount()

  vi.mocked(getMailBroadcastProgress).mockResolvedValueOnce({
    ...totals,
    status: 'succeeded',
    request_id: id,
  })
  useAuthStore
    .getState()
    .auth.setUser({ id: 7, username: 'operator', role: 10 })
  const restored = mountBroadcast()
  await waitFor(() =>
    expect(restored.result.current.result?.status).toBe('succeeded')
  )
  expect(restored.result.current.busy).toBe(false)
  expect(getMailBroadcastProgress).toHaveBeenCalledOnce()
  expect(sendMailBroadcast).toHaveBeenCalledOnce()
  restored.unmount()
})
