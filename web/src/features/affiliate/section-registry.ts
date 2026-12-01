import type { AffiliateTabKey } from './index'

const AFFILIATE_SECTION_TABS = {
  activity: 'activity',
  leaders: 'leaders',
  users: 'invitees',
  earnings: 'records',
  withdrawals: 'withdrawals',
  settings: 'settings',
  ranking: 'admin-ranking',
} as const satisfies Record<string, AffiliateTabKey>

export const AFFILIATE_SECTION_IDS = Object.keys(AFFILIATE_SECTION_TABS)

export function getAffiliateTabForSection(
  section: string
): AffiliateTabKey | null {
  return (
    AFFILIATE_SECTION_TABS[section as keyof typeof AFFILIATE_SECTION_TABS] ??
    null
  )
}
