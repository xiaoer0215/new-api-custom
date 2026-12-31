import { splitBillingExprAndRequestRules } from '@/features/pricing/lib/billing-expr'
import {
  parseVisualBillingDocument,
  type VisualPricingNode,
} from '@/features/pricing/lib/billing-expression/visual'

export type PricingRoute = {
  model: string
  group: string
  channel_id: number
  mapped: string
  conflict: boolean
  published: boolean
  group_ratio: number
}

export type PricingReview = {
  routes: PricingRoute[]
  prices: Record<string, Record<string, unknown>>
  quota_per_unit: number
}

export type AuditBatch = {
  id: string
  at: number
  actor: string
  actor_id: number
  batch: {
    source: string
    models: string[]
    groups: string[]
    changes: {
      name: string
      kind: string
      field: string
      previous: unknown
      current: unknown
    }[]
  }
}

type Tier = {
  id: string
  label: string
  unit: 'token' | 'request'
  prices: Record<string, number>
}

function priceLeaves(node: VisualPricingNode): Tier[] {
  if (node.kind === 'branch') {
    return [...priceLeaves(node.yes), ...priceLeaves(node.no)]
  }
  const prices =
    node.billingUnit === 'request'
      ? { fixed: Number(node.fixedPrice) }
      : Object.fromEntries(
          node.prices.map((term) => [term.variable, Number(term.value)])
        )
  return [{ id: node.id, label: node.label, unit: node.billingUnit, prices }]
}

// Show the saved billing mode and price per group. No per-user discount,
// request rule or tool surcharge is included in these base prices.
export function reviewRoute(route: PricingRoute, review: PricingReview) {
  const values = review.prices[route.model] ?? {}
  const mode = values['billing_setting.billing_mode']
  const expression = values['billing_setting.billing_expr']
  const plugin = values['billing_setting.plugin_billing_expr']
  const fixed = values.ModelPrice
  const ratio = values.ModelRatio
  let tiers: Tier[] = []
  let status: 'configured' | 'missing' | 'conflict' | 'custom' = 'configured'
  if (mode === 'tiered_expr') {
    if (typeof expression !== 'string' || !expression.trim()) status = 'missing'
    else {
      const { billingExpr } = splitBillingExprAndRequestRules(expression)
      const doc = parseVisualBillingDocument(billingExpr)
      if (doc && !doc.imageCount) tiers = priceLeaves(doc.root)
      else status = 'custom'
    }
  } else if (typeof fixed === 'number') {
    tiers = [{ id: 'request', label: '', unit: 'request', prices: { fixed } }]
    if (typeof ratio === 'number') status = 'conflict'
  } else if (typeof ratio === 'number' && review.quota_per_unit > 0) {
    const p = (ratio * 1_000_000) / review.quota_per_unit
    const prices: Record<string, number> = { p }
    for (const [key, field] of [
      ['c', 'CompletionRatio'],
      ['cr', 'CacheRatio'],
      ['cc', 'CreateCacheRatio'],
    ]) {
      const multiplier = values[field]
      if (typeof multiplier === 'number') prices[key] = p * multiplier
    }
    tiers = [{ id: 'token', label: '', unit: 'token', prices }]
  } else status = plugin ? 'custom' : 'missing'
  if (route.conflict) status = 'conflict'
  const tokenTiers = tiers.filter((tier) => tier.unit === 'token')
  // Cache terms are optional. Absent terms remain covered by the base
  // price. Highlight an omitted input/output lane only if a sibling uses it.
  const expected = ['p', 'c'].filter((key) =>
    tokenTiers.some((tier) => key in tier.prices)
  )
  const rows = tiers.map((tier) => {
    const missing =
      tier.unit === 'token'
        ? expected.filter((key) => !(key in tier.prices))
        : []
    const amounts = Object.entries(tier.prices).map(([field, price]) => ({
      field,
      price,
      sale: price * route.group_ratio,
    }))
    const free =
      !missing.length &&
      amounts.length > 0 &&
      amounts.every(({ sale }) => sale === 0)
    return { ...tier, amounts, free, missing }
  })
  return {
    status,
    rows,
    expression: typeof expression === 'string' ? expression : '',
  }
}
