import { z } from 'zod'

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { ApiResponse } from '../types'

const toggle = z.enum(['', 'true', 'false'])
const optionalLimit = (max: number) =>
  z
    .string()
    .refine((value) => !value || (/^\d+$/.test(value) && Number(value) <= max))

export const batchFormSchema = z
  .object({
    action: z.enum(['limits', 'grant', 'extend', 'reset', 'revoke']),
    concurrency_limit: optionalLimit(1000),
    rate_limit_rpm: optionalLimit(1000000),
    access_restricted: toggle,
    block_topup: toggle,
    plan_id: z.string(),
    days: z.string(),
  })
  .refine((values) => {
    switch (values.action) {
      case 'limits':
        return Boolean(
          values.concurrency_limit ||
          values.rate_limit_rpm ||
          values.access_restricted ||
          values.block_topup
        )
      case 'grant':
        return /^[1-9]\d*$/.test(values.plan_id)
      case 'extend':
        return /^[1-9]\d*$/.test(values.days) && Number(values.days) <= 3650
      default:
        return true
    }
  })

export type BatchForm = z.infer<typeof batchFormSchema>
export type BatchMode = 'limits' | 'grant' | 'subscriptions'

interface Limits {
  concurrency_limit?: number
  rate_limit_rpm?: number
  access_restricted?: boolean
  block_topup?: boolean
}

export function batchChange(form: BatchForm) {
  const { action } = form
  if (action === 'limits') {
    const limits: Limits = {}
    if (form.concurrency_limit) {
      limits.concurrency_limit = Number(form.concurrency_limit)
    }
    if (form.rate_limit_rpm) limits.rate_limit_rpm = Number(form.rate_limit_rpm)
    if (form.access_restricted) {
      limits.access_restricted = form.access_restricted === 'true'
    }
    if (form.block_topup) limits.block_topup = form.block_topup === 'true'
    return { action, limits }
  }
  if (action === 'grant') return { action, plan_id: Number(form.plan_id) }
  if (action === 'extend') return { action, days: Number(form.days) }
  return { action }
}

export type BatchChange = ReturnType<typeof batchChange>

export interface BatchItem {
  target_id: number
  user_id: number
  username?: string
  plan?: string
  before?: Limits
  old_end?: number
  new_end?: number
  used?: number
  error?: string
  revision?: string
  replay?: boolean
}

export interface BatchResult {
  batch_id: string
  items: BatchItem[]
}

export function pendingBatchItems(batch: BatchResult, executed: boolean) {
  return batch.items.filter(
    (item) =>
      item.revision &&
      (executed
        ? item.error === 'failed' || item.error === 'cache'
        : !item.error)
  )
}

export async function submitBatch(
  change: BatchChange,
  ids: number[],
  previous?: BatchResult
) {
  const endpoint =
    change.action === 'limits'
      ? '/api/user/batch-limits'
      : '/api/subscription/admin/batch'
  const response = await api.post<ApiResponse<BatchResult>>(endpoint, {
    ...change,
    ids,
    preview: !previous,
    ...(previous && {
      batch_id: previous.batch_id,
      checks: Object.fromEntries(
        previous.items
          .filter((item) => ids.includes(item.target_id))
          .map((item) => [item.target_id, item.revision])
      ),
    }),
  })
  const { data } = requireServerSuccess(response.data)
  if (
    !data ||
    !data.batch_id ||
    data.items.length !== ids.length ||
    (previous && data.batch_id !== previous.batch_id)
  ) {
    throw new Error('Operation failed')
  }
  if (!previous) return data
  const responses = new Map(data.items.map((item) => [item.target_id, item]))
  return {
    batch_id: data.batch_id,
    items: previous.items.map((item) => {
      const updated = responses.get(item.target_id)
      return updated ? { ...updated, revision: item.revision } : item
    }),
  }
}
