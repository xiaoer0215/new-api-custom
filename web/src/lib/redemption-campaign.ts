import type { TFunction } from 'i18next'

// Stored values stay unchanged across interface languages and match existing categories.
export const REDEMPTION_CAMPAIGNS = [
  { value: '新人福利', label: 'New user benefit' },
  { value: '月度福利', label: 'Monthly benefit' },
  { value: '季度福利', label: 'Quarterly benefit' },
] as const

export function redemptionCampaignLabel(campaign: string, t: TFunction) {
  const preset = REDEMPTION_CAMPAIGNS.find((item) => item.value === campaign)
  return preset ? t(preset.label) : campaign
}

export const REDEMPTION_ACCOUNT_MESSAGE =
  'You have already redeemed a code of this type and are currently not eligible for this campaign.'
export const REDEMPTION_ENVIRONMENT_MESSAGE =
  'An account associated with yours has already redeemed a code of this type. You are currently not eligible for this campaign.'
