import type { TopupInfo } from '../types'

interface ProcessingFeeTier {
  start_amount: number
  end_amount: number
  fixed_fee: number
  rate: number
}

interface ProcessingFeeConfig {
  threshold: number
  amount: number
  rate: number
  methods: string[]
  tiers: ProcessingFeeTier[]
}

function toFiniteNumber(value: unknown): number {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

function parseList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string') return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : value.split(',')
  } catch {
    return value.split(',')
  }
}

export function getProcessingFeeConfig(
  topupInfo: TopupInfo | null | undefined
): ProcessingFeeConfig {
  const tiers = parseList(topupInfo?.processing_fee_tiers)
    .filter(
      (tier): tier is Record<string, unknown> =>
        !!tier && typeof tier === 'object'
    )
    .map((tier) => ({
      start_amount: Math.max(0, toFiniteNumber(tier.start_amount ?? tier.min)),
      end_amount: Math.max(0, toFiniteNumber(tier.end_amount ?? tier.max)),
      fixed_fee: Math.max(0, toFiniteNumber(tier.fixed_fee ?? tier.amount)),
      rate: Math.max(0, toFiniteNumber(tier.rate)),
    }))
    .filter(
      (tier) =>
        (tier.fixed_fee > 0 || tier.rate > 0) &&
        (tier.end_amount <= 0 || tier.end_amount > tier.start_amount)
    )
    .sort((a, b) => a.start_amount - b.start_amount)
    .slice(0, 5)

  return {
    threshold: Math.max(0, toFiniteNumber(topupInfo?.processing_fee_threshold)),
    amount: Math.max(0, toFiniteNumber(topupInfo?.processing_fee_amount)),
    rate: Math.max(0, toFiniteNumber(topupInfo?.processing_fee_rate)),
    methods: parseList(topupInfo?.processing_fee_methods)
      .map((method) => String(method).trim().toLowerCase())
      .filter(Boolean),
    tiers,
  }
}

export function getProcessingFeeForAmount(
  baseAmount: number,
  method: string | undefined,
  topupInfo: TopupInfo | null | undefined
): number {
  const config = getProcessingFeeConfig(topupInfo)
  const amount = toFiniteNumber(baseAmount)
  const normalizedMethod = method?.trim().toLowerCase()
  if (
    amount <= 0 ||
    amount > config.threshold ||
    !normalizedMethod ||
    !config.methods.includes(normalizedMethod)
  ) {
    return 0
  }

  const tier = config.tiers.find(
    (item) =>
      amount >= item.start_amount &&
      (item.end_amount <= 0 || amount <= item.end_amount)
  )
  const fee = tier
    ? tier.fixed_fee + (amount * tier.rate) / 100
    : config.amount + (amount * config.rate) / 100
  return Number.isFinite(fee) && fee > 0 ? fee : 0
}

export function estimateProcessingFeeFromTotal(
  totalAmount: number,
  method: string | undefined,
  topupInfo: TopupInfo | null | undefined
): number {
  const total = toFiniteNumber(totalAmount)
  const config = getProcessingFeeConfig(topupInfo)
  if (total <= 0 || config.threshold <= 0) return 0

  let baseAmount = total
  for (let index = 0; index < 8; index += 1) {
    const fee = getProcessingFeeForAmount(baseAmount, method, topupInfo)
    const nextBaseAmount = Math.max(0, total - fee)
    if (Math.abs(nextBaseAmount - baseAmount) < 0.000001) {
      return Math.round(Math.max(0, total - nextBaseAmount) * 100) / 100
    }
    baseAmount = nextBaseAmount
  }

  return (
    Math.round(
      Math.max(0, getProcessingFeeForAmount(baseAmount, method, topupInfo)) *
        100
    ) / 100
  )
}
