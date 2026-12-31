import { z } from 'zod'

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { ApiResponse } from '../../wallet/types'

export const campaignSchema = z.object({
  id: z.number().int().nonnegative(),
  name: z.string().trim().min(1).max(48),
  source: z.string().trim().max(48),
  enabled: z.boolean(),
})

export type CampaignForm = z.infer<typeof campaignSchema>

export interface CampaignStats extends CampaignForm {
  code: string
  invite_count: number
  top_up_quota: number
  commission_quota: number
}

interface CampaignReport {
  items: CampaignStats[]
  history_quota: number
  adjustment_quota: number
}

export async function getCampaignReport(adminUserId?: number) {
  const path =
    adminUserId === undefined
      ? '/api/user/affiliate/codes'
      : `/api/user/admin/affiliate/codes/${adminUserId}`
  const res = await api.get<ApiResponse<CampaignReport>>(path)
  const { data } = requireServerSuccess(res.data)
  if (!data) throw new Error('Operation failed')
  return data
}

export async function saveCampaign(form: CampaignForm) {
  const res = await api.post<ApiResponse>('/api/user/affiliate/codes', form)
  return requireServerSuccess(res.data)
}
