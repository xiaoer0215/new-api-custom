import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAuthStore } from '@/stores/auth-store'

import { getMailBroadcastProgress, sendMailBroadcast } from './api'
import type { MailBroadcastPayload, MailBroadcastResult } from './types'

function storedBroadcastId(key: string) {
  try {
    const id = sessionStorage.getItem(key)
    return id && /^[a-f0-9]{32}$/.test(id) ? id : ''
  } catch {
    return ''
  }
}

function rememberBroadcast(key: string, id: string) {
  try {
    if (id) sessionStorage.setItem(key, id)
    else sessionStorage.removeItem(key)
  } catch {
    // Without browser storage the active page can still track the job in memory.
  }
}

export function useMailBroadcast() {
  const { t } = useTranslation()
  const userId = useAuthStore((state) => state.auth.user?.id)
  const storageKey = `mail-broadcast:pending:${userId}`
  const client = useQueryClient()
  const [requestId, setRequestId] = useState(() =>
    storedBroadcastId(storageKey)
  )
  const [lastResult, setLastResult] = useState<MailBroadcastResult>()
  const submitting = useRef(false)
  const key = (id: string) => ['mail-broadcast', userId, id] as const
  const submission = useMutation({
    mutationFn: sendMailBroadcast,
    retry: false,
    onSuccess: (response, payload) => {
      if (!response.success) {
        rememberBroadcast(storageKey, '')
        toast.error(t(response.message || 'Failed to send broadcast'))
        return
      }
      const result = response.data
      if (result && !result.request_id) {
        // A server from before background delivery returns the final totals.
        setLastResult(result)
        rememberBroadcast(storageKey, '')
        return
      }
      const id = payload.request_id
      if (result?.request_id === id) client.setQueryData(key(id), result)
      setRequestId(id)
    },
    onError: (_error, payload) => {
      // The server may already have committed the job. Recover by reading it,
      // never by repeating a send after a gateway or connection failure.
      setRequestId(payload.request_id)
    },
    onSettled: () => {
      submitting.current = false
    },
  })
  const progress = useQuery({
    queryKey: key(requestId),
    queryFn: ({ signal }) => getMailBroadcastProgress(requestId, signal),
    enabled: Boolean(requestId),
    staleTime: 2500,
    refetchOnWindowFocus: (query) => query.state.data !== null,
    retry: 1,
    refetchIntervalInBackground: false,
    refetchInterval: ({ state }) => {
      if (state.status === 'error') return false
      const status = state.data?.status
      return status === 'pending' || status === 'running' ? 3000 : false
    },
  })

  const result = requestId ? progress.data : lastResult
  useEffect(() => {
    if (!requestId || result === undefined) return
    if (result?.status === 'pending' || result?.status === 'running') return
    rememberBroadcast(storageKey, '')
    if (!result) return
    setLastResult(result)
    setRequestId('')
    if (result.status === 'failed') {
      toast.error(t(result.message || 'Failed to send broadcast'))
      return
    }
    const summary = t(
      'Broadcast completed: mail success {{sent}}, failed {{failed}}, platform messages {{inbox}}, skipped {{skipped}}',
      {
        sent: result.sent,
        failed: result.failed,
        inbox: result.site_message_sent,
        skipped: result.skipped,
      }
    )
    if (result.failed) toast.warning(summary)
    else toast.success(summary)
  }, [requestId, result, storageKey, t])

  const busy =
    submission.isPending ||
    Boolean(requestId && (result !== null || progress.isFetching))
  const send = (payload: MailBroadcastPayload) => {
    if (busy || submitting.current || !userId) return
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
      n.toString(16).padStart(2, '0')
    ).join('')
    submitting.current = true
    rememberBroadcast(storageKey, id)
    setRequestId('')
    setLastResult(undefined)
    submission.mutate({ ...payload, request_id: id })
  }

  return {
    busy: busy || !userId,
    result,
    send,
    checking: progress.isFetching,
    check: progress.refetch,
    unknown: Boolean(requestId && progress.isError),
    missing: Boolean(requestId && !progress.isError && result === null),
  }
}
