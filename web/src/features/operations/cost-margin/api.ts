import { z } from 'zod'

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

const amount = z.number().finite().nonnegative()
const id = z.number().int().nonnegative()
export const sources = ['bill', 'delta', 'estimate', 'unknown'] as const
const entry = z.object({
  id: id.positive(),
  created_at: id,
  user_id: id,
  channel_id: id,
  channel_name: z.string(),
  model: z.string(),
  group: z.string(),
  price: amount,
  cost: amount.nullable(),
  source: z.enum(sources),
  cost_reason: z.string().optional(),
  cost_sampled_at: id.optional(),
  request_id: z.string().optional(),
  prompt_tokens: z.number().int().optional(),
  completion_tokens: z.number().int().optional(),
  response_status: z.string().optional(),
  attempt_channels: z.array(id).optional(),
  request_events: z
    .array(
      z.object({
        id,
        at: id,
        channel_id: id,
        kind: z.string(),
        refund: amount.optional(),
        cost: amount.optional(),
      })
    )
    .optional(),
  commission: amount.nullable(),
  cost_batch: z
    .object({
      id: id.positive().optional(),
      cross_channel: z.boolean().optional(),
      first_id: id.positive(),
      last_id: id.positive(),
      calls: id.positive(),
      cost: amount,
    })
    .nullable()
    .optional(),
  portions: z
    .array(
      z.object({
        batch: z.string(),
        kind: z.enum(['first', 'repeat', 'direct']),
        rate: amount,
        amount,
        commission: amount,
        credit: amount,
        remaining: amount,
      })
    )
    .nullish()
    .transform((value) => value ?? []),
})
const unallocatedCost = z.object({
  channel_id: id.positive(),
  channel_name: z.string(),
  from_sampled_at: id,
  to_sampled_at: id.positive(),
  amount: amount.nullable(),
  calls: id,
  reason: z.string(),
})
const channelSample = z.object({
  channel_id: id,
  channel_name: z.string(),
  status: z.string(),
  protocol: z.string().optional(),
  checked_at: id.optional(),
  retry_at: id.optional(),
  http_code: id.optional(),
  stale: z.boolean().optional(),
  rate: amount.optional(),
  rate_sampled_at: id.optional(),
  rate_status: z.string().optional(),
})
const page = z.object({
  items: z.array(entry).nullable(),
  channel_samples: z.array(channelSample).nullish(),
  unallocated_costs: z.array(unallocatedCost).nullish(),
  earliest: id,
  has_more: z.boolean(),
  next_id: id.optional(),
})
export type Entry = z.infer<typeof entry>
export type ChannelSample = z.infer<typeof channelSample>
export type UnallocatedCost = z.infer<typeof unallocatedCost>
export type Ledger = {
  items: Entry[]
  channelSamples?: ChannelSample[]
  unallocatedCosts?: UnallocatedCost[]
  earliest: number
  pagesLoaded?: number
  hasMore?: boolean
}
export async function fetchLedger(
  start: number,
  end: number,
  signal: AbortSignal,
  onProgress?: (ledger: Ledger) => void
): Promise<Ledger> {
  const items: Entry[] = []
  let unallocatedCosts: UnallocatedCost[] = []
  let channelSamples: ChannelSample[] = []
  let before: number | undefined
  let pagesLoaded = 0
  for (;;) {
    // This query can be canceled when the route/search changes. The shared GET
    // deduplicator reuses the first promise and its AbortSignal, so another
    // observer could inherit an already-aborted request. Keep this paginated
    // report request independent.
    const response = await api.get('/api/channel/cost-margin', {
      params: { start, end, before_id: before },
      signal,
      disableDuplicate: true,
      timeout: 30_000,
    })
    const result = page.parse(requireServerSuccess(response.data).data)
    const rows = result.items ?? []
    // The server sends period-wide intervals on the first page only.
    if (!before) {
      unallocatedCosts = result.unallocated_costs ?? []
      channelSamples = result.channel_samples ?? []
    }
    if (
      result.has_more &&
      (!result.next_id || (before !== undefined && result.next_id >= before))
    ) {
      throw new Error('Invalid cost report cursor')
    }
    items.push(...rows)
    pagesLoaded += 1
    const ledger = {
      items: [...items],
      channelSamples,
      unallocatedCosts,
      earliest: result.earliest,
      pagesLoaded,
      hasMore: result.has_more,
    }
    if (pagesLoaded === 1 || pagesLoaded % 5 === 0 || !result.has_more) {
      onProgress?.(ledger)
    }
    if (!result.has_more) return ledger
    // Channel tests are filtered after pagination, so an empty page can still advance.
    before = result.next_id
  }
}
