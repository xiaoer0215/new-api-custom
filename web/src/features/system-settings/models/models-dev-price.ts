/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  parseVisualBillingDocument,
  serializeVisualBillingDocument,
  type VisualCondition,
  type VisualPricingNode,
} from '@/features/pricing/lib/billing-expression/visual'

import { fetchUpstreamRatios } from '../api'
import type { ModelsDevCost, ModelsDevCostTier } from '../types'
import { MODELS_DEV_PRESET } from './constants'

const modelsDevPriceFields = [
  'input',
  'output',
  'cache_read',
  'cache_write',
] as const

function isValidPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isValidCostTier(value: unknown): value is ModelsDevCostTier {
  if (typeof value !== 'object' || value === null) return false
  const tier = value as Partial<ModelsDevCostTier>
  if (
    !tier.tier ||
    tier.tier.type !== 'context' ||
    !isValidPrice(tier.tier.size) ||
    tier.tier.size === 0 ||
    !isValidPrice(tier.input) ||
    !isValidPrice(tier.output)
  ) {
    return false
  }
  return ['cache_read', 'cache_write'].every((field) => {
    const price = tier[field as keyof ModelsDevCostTier]
    return price == null || isValidPrice(price)
  })
}

function isValidModelsDevCost(value: ModelsDevCost): boolean {
  if (!isValidPrice(value.input)) return false
  const basePricesAreValid = modelsDevPriceFields.every((field) => {
    const price = value[field]
    return price == null || isValidPrice(price)
  })
  if (!basePricesAreValid) return false
  if (value.tiers === undefined) return true
  if (!Array.isArray(value.tiers) || !value.tiers.every(isValidCostTier)) {
    return false
  }
  const sizes = value.tiers.map((tier) => tier.tier.size)
  return new Set(sizes).size === sizes.length
}

function costTerms(cost: ModelsDevCost | ModelsDevCostTier): string[] {
  const terms: string[] = []
  if (cost.input != null) terms.push(`p * ${cost.input}`)
  if (cost.output != null) terms.push(`c * ${cost.output}`)
  if (cost.cache_read != null) terms.push(`cr * ${cost.cache_read}`)
  if (cost.cache_write != null) terms.push(`cc * ${cost.cache_write}`)
  return terms
}

function tierExpression(
  label: string,
  cost: ModelsDevCost | ModelsDevCostTier
) {
  return `tier(${JSON.stringify(label)}, ${costTerms(cost).join(' + ')})`
}

function contextTierExpression(cost: ModelsDevCost): string {
  const tiers = [...(cost.tiers ?? [])].sort(
    (left, right) => left.tier.size - right.tier.size
  )
  const finalTier = tiers.at(-1)
  if (!finalTier) return tierExpression('base', cost)
  let expression = tierExpression(
    `context_over_${finalTier.tier.size}`,
    finalTier
  )
  for (let index = tiers.length - 1; index >= 0; index -= 1) {
    const previousTier = index > 0 ? tiers.at(index - 1) : undefined
    const currentTier = previousTier ?? cost
    const label = previousTier
      ? `context_over_${previousTier.tier.size}`
      : 'base'
    const currentLimit = tiers[index].tier.size
    expression = `len <= ${currentLimit} ? ${tierExpression(label, currentTier)} : ${expression}`
  }
  return expression
}

function hasOnlyTokenPrices(node: VisualPricingNode): boolean {
  return (
    node.kind === 'tier' &&
    node.billingUnit === 'token' &&
    node.prices.every((price) =>
      ['p', 'c', 'cr', 'cc', 'cc1h', 'cc12h'].includes(price.variable)
    )
  )
}

function isContextLengthCondition(
  condition: VisualCondition
): condition is Extract<VisualCondition, { kind: 'comparison' }> {
  if (condition.kind !== 'comparison' || condition.probe !== 'len') {
    return false
  }
  if (condition.operator !== '<=') return false
  const threshold = Number(condition.value)
  return Number.isFinite(threshold) && threshold > 0
}

function hasOnlyContextBranches(root: VisualPricingNode): boolean {
  let current = root
  let previousThreshold = 0
  while (current.kind === 'branch') {
    if (!isContextLengthCondition(current.condition)) return false
    const threshold = Number(current.condition.value)
    if (threshold <= previousThreshold || !hasOnlyTokenPrices(current.yes)) {
      return false
    }
    previousThreshold = threshold
    current = current.no
  }
  return hasOnlyTokenPrices(current)
}

export async function fetchModelsDevPrice(model: string) {
  const response = await fetchUpstreamRatios({
    upstreams: [MODELS_DEV_PRESET],
    model_name: model,
    timeout: 10,
    include_unchanged: true,
  })
  const failure = response.data?.test_results?.find(
    (result) => result.status === 'error'
  )
  if (!response.success || !response.data || failure) {
    throw new Error(failure?.error || response.message)
  }
  const cost = response.data.models_dev_cost
  if (!cost) return null
  if (!isValidModelsDevCost(cost)) throw new Error()
  const source = response.data.models_dev_model || model
  const provider = response.data.models_dev_provider
  return { cost, source: provider ? `${provider} / ${source}` : source }
}

// A zero-priced cache term still excludes cached tokens from the input charge.
export function fillModelsDevExpression(
  expression: string,
  cost: ModelsDevCost
) {
  if (!isValidModelsDevCost(cost)) return null

  const document = parseVisualBillingDocument(expression)
  if (
    !document ||
    document.imageCount ||
    !hasOnlyContextBranches(document.root)
  ) {
    return null
  }
  if (cost.tiers?.length) return contextTierExpression(cost)
  if (document.root.kind === 'branch') return tierExpression('base', cost)

  const fields = [
    ['p', cost.input],
    ['c', cost.output],
    ['cr', cost.cache_read],
    ['cc', cost.cache_write],
  ] as const
  // models.dev amounts and token expressions both use USD per million tokens.
  document.root.prices = fields.flatMap(([variable, value]) => {
    if (value == null) return []
    return [{ variable, value: String(value) }]
  })
  const result = serializeVisualBillingDocument(document)
  return result.ok ? result.source : null
}
