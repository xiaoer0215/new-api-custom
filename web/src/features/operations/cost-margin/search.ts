import { z } from 'zod'

const pageIndex = z.coerce
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER)
  .optional()
  .catch(undefined)
export const marginSearch = z.preprocess(
  (input) => {
    // Accept links saved before report-specific search keys were introduced.
    if (!input || typeof input !== 'object') return input
    const params = input as Record<string, unknown>
    return {
      ...params,
      dimension: params.dimension ?? params.view,
      basis: params.basis ?? params.unit,
      compareMetric: params.compareMetric ?? params.metric,
    }
  },
  z.object({
    period: z
      .enum(['today', 'week', 'month', 'current'])
      .optional()
      .catch(undefined),
    month: z
      .string()
      .regex(/^\d{4}-(?:0[1-9]|1[0-2])$/)
      .optional()
      .catch(undefined),
    dimension: z
      .enum(['user', 'channel', 'model', 'group'])
      .optional()
      .catch(undefined),
    basis: z.enum(['daily', 'monthly']).optional().catch(undefined),
    pane: z.enum(['split', 'source']).optional().catch(undefined),
    source: z
      .enum(['bill', 'delta', 'estimate', 'batch', 'unknown'])
      .optional()
      .catch(undefined),
    loss: z.literal(true).optional().catch(undefined),
    affiliate: z.literal(true).optional().catch(undefined),
    sort: z
      .enum([
        'count',
        'price',
        'cost',
        'commission',
        'combined',
        'margin',
        'rate',
      ])
      .optional()
      .catch(undefined),
    order: z.enum(['asc', 'desc']).optional().catch(undefined),
    panel: z.enum(['compare', 'rules', 'detail']).optional().catch(undefined),
    compareMetric: z
      .enum(['price', 'cost', 'commission', 'margin'])
      .optional()
      .catch(undefined),
    call: pageIndex,
    page: pageIndex,
  })
)
export type MarginSearch = z.infer<typeof marginSearch>
export type ChangeSearch = (
  updates: Partial<MarginSearch>,
  replace?: boolean
) => void
