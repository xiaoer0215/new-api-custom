import { api } from '@/lib/api'

import type {
  RedemptionRequest,
  PaymentRequest,
  AmountRequest,
  AffiliateTransferRequest,
  ApiResponse,
  TopupInfoResponse,
  RedemptionResponse,
  AmountResponse,
  PaymentResponse,
  StripePaymentResponse,
  AffiliateCodeResponse,
  AffiliateTransferResponse,
  AffiliateSummaryResponse,
  AffiliateRecordsResponse,
  AffiliateInviteesResponse,
  AffiliateLeaderboardResponse,
  AffiliateWithdrawRequest,
  AffiliateWithdrawResponse,
  AffiliateWithdrawalsResponse,
  AdminAffiliateInviteRelationsResponse,
  AdminAffiliateCommissionRecordsResponse,
  AdminAffiliateWithdrawalsResponse,
  AdminAffiliateTotalRankingResponse,
  AffiliateSettingsResponse,
  AffiliateSettings,
  AffiliateInvitationRewardResponse,
  AffiliateInvitationRewardReviewRequest,
  BillingHistoryResponse,
  BillingStatsResponse,
  CompleteOrderRequest,
  CreemPaymentRequest,
  CreemPaymentResponse,
  WaffoPaymentRequest,
  WaffoPaymentResponse,
  WaffoPancakePaymentRequest,
  WaffoPancakePaymentResponse,
} from './types'

// ============================================================================
// Wallet API Functions
// ============================================================================

/**
 * Check if API response is successful
 */
export function isApiSuccess(response: ApiResponse): boolean {
  return response.success === true || response.message === 'success'
}

/**
 * Get topup configuration info
 */
export async function getTopupInfo(): Promise<TopupInfoResponse> {
  const res = await api.get('/api/user/topup/info')
  return res.data
}

/**
 * Redeem a topup code
 */
export async function redeemTopupCode(
  request: RedemptionRequest
): Promise<RedemptionResponse> {
  const { getStableDeviceFingerprint } =
    await import('./lib/device-fingerprint')
  const deviceFingerprint = await getStableDeviceFingerprint()
  const res = await api.post('/api/user/topup', request, {
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
  })
  return res.data
}

export async function previewTopupCode(key: string) {
  const { getStableDeviceFingerprint } =
    await import('./lib/device-fingerprint')
  const deviceFingerprint = await getStableDeviceFingerprint()
  const res = await api.post('/api/redemption/preview', { key }, {
    headers: { 'X-Device-Fingerprint': deviceFingerprint },
    skipBusinessError: true,
  } as Record<string, unknown>)
  return res.data as {
    success: boolean
    message?: string
    data?: {
      eligible: boolean
      reason?: string
      quota: number
      starts_at: number
      expires_at: number
      campaign: string
    }
  }
}

/**
 * Calculate payment amount for regular payment
 */
export async function calculateAmount(
  request: AmountRequest
): Promise<AmountResponse> {
  const res = await api.post('/api/user/amount', request, {
    skipBusinessError: true,
  } as Record<string, unknown>)
  return res.data
}

/**
 * Calculate payment amount for Stripe payment
 */
export async function calculateStripeAmount(
  request: AmountRequest
): Promise<AmountResponse> {
  const res = await api.post('/api/user/stripe/amount', request, {
    skipBusinessError: true,
  } as Record<string, unknown>)
  return res.data
}

/**
 * Request regular payment
 */
export async function requestPayment(
  request: PaymentRequest
): Promise<PaymentResponse> {
  const res = await api.post('/api/user/pay', request, {
    skipBusinessError: true,
  } as Record<string, unknown>)
  return {
    ...res.data,
    url: res.data.url || (res as unknown as { url?: string }).url,
  }
}

/**
 * Request Stripe payment
 */
export async function requestStripePayment(
  request: PaymentRequest
): Promise<StripePaymentResponse> {
  const res = await api.post('/api/user/stripe/pay', request, {
    skipBusinessError: true,
  } as Record<string, unknown>)
  return res.data
}

/**
 * Request Creem payment
 */
export async function requestCreemPayment(
  request: CreemPaymentRequest
): Promise<CreemPaymentResponse> {
  const res = await api.post('/api/user/creem/pay', request, {
    skipBusinessError: true,
  } as Record<string, unknown>)
  return res.data
}

/**
 * Request Waffo payment
 */
export async function requestWaffoPayment(
  request: WaffoPaymentRequest
): Promise<WaffoPaymentResponse> {
  const res = await api.post('/api/user/waffo/pay', request, {
    skipBusinessError: true,
  } as Record<string, unknown>)
  return res.data
}

/**
 * Calculate payment amount for Waffo payment
 */
export async function calculateWaffoAmount(
  request: AmountRequest
): Promise<AmountResponse> {
  const res = await api.post('/api/user/waffo/amount', request, {
    skipBusinessError: true,
  } as Record<string, unknown>)
  return res.data
}

/**
 * Calculate payment amount for Waffo Pancake payment
 */
export async function calculateWaffoPancakeAmount(
  request: AmountRequest
): Promise<AmountResponse> {
  const res = await api.post('/api/user/waffo-pancake/amount', request, {
    skipBusinessError: true,
  } as Record<string, unknown>)
  return res.data
}

/**
 * Request Waffo Pancake payment
 */
export async function requestWaffoPancakePayment(
  request: WaffoPancakePaymentRequest
): Promise<WaffoPancakePaymentResponse> {
  const res = await api.post('/api/user/waffo-pancake/pay', request, {
    skipBusinessError: true,
  } as Record<string, unknown>)
  return res.data
}

/**
 * Get affiliate code
 */
export async function getAffiliateCode(): Promise<AffiliateCodeResponse> {
  const res = await api.get('/api/user/aff')
  return res.data
}

export async function resetAffiliateCode(): Promise<AffiliateCodeResponse> {
  const res = await api.post('/api/user/affiliate/code/reset')
  return res.data
}

/**
 * Transfer affiliate quota to balance
 */
export async function transferAffiliateQuota(
  request: AffiliateTransferRequest
): Promise<AffiliateTransferResponse> {
  const res = await api.post('/api/user/affiliate/transfer', request)
  return res.data
}

export async function getAffiliateSummary(): Promise<AffiliateSummaryResponse> {
  const res = await api.get('/api/user/affiliate/summary')
  return res.data
}

export async function getAffiliateRecords(
  page: number,
  pageSize: number,
  filters?: { month?: string; kind?: string }
): Promise<AffiliateRecordsResponse> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
  })
  if (filters?.month) params.set('month', filters.month)
  if (filters?.kind) params.set('kind', filters.kind)
  const res = await api.get(`/api/user/affiliate/records?${params.toString()}`)
  return res.data
}

export async function getAffiliateInvitees(
  page: number,
  pageSize: number,
  keyword?: string
): Promise<AffiliateInviteesResponse> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
  })
  if (keyword) params.set('keyword', keyword)
  const res = await api.get(`/api/user/affiliate/invitees?${params.toString()}`)
  return res.data
}

export async function getAffiliateLeaderboard(
  limit = 10
): Promise<AffiliateLeaderboardResponse> {
  const res = await api.get(`/api/user/affiliate/leaderboard?limit=${limit}`)
  return res.data
}

export async function createAffiliateWithdrawal(
  request: AffiliateWithdrawRequest
): Promise<AffiliateWithdrawResponse> {
  const res = await api.post('/api/user/affiliate/withdraw', request)
  return res.data
}

export async function getAffiliateWithdrawals(
  page: number,
  pageSize: number
): Promise<AffiliateWithdrawalsResponse> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
  })
  const res = await api.get(
    `/api/user/affiliate/withdrawals?${params.toString()}`
  )
  return res.data
}

export async function getAdminAffiliateInviteRelations(
  page: number,
  pageSize: number,
  keyword?: string
): Promise<AdminAffiliateInviteRelationsResponse> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
  })
  if (keyword) {
    params.append('keyword', keyword)
  }
  const res = await api.get(
    `/api/user/admin/affiliate/invite-relations?${params.toString()}`
  )
  return res.data
}

export async function unbindAdminAffiliateInviteRelation(
  inviterId: number,
  inviteeId: number
): Promise<ApiResponse> {
  const res = await api.post(
    '/api/user/admin/affiliate/invite-relations/unbind',
    { inviter_id: inviterId, invitee_id: inviteeId }
  )
  return res.data
}

export async function getAdminAffiliateRecords(
  page: number,
  pageSize: number,
  keyword?: string
): Promise<AdminAffiliateCommissionRecordsResponse> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
  })
  if (keyword) {
    params.append('keyword', keyword)
  }
  const res = await api.get(
    `/api/user/admin/affiliate/records?${params.toString()}`
  )
  return res.data
}

export async function getAdminAffiliateWithdrawals(
  page: number,
  pageSize: number,
  keyword?: string,
  status?: string
): Promise<AdminAffiliateWithdrawalsResponse> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
  })
  if (keyword) {
    params.append('keyword', keyword)
  }
  if (status) {
    params.append('status', status)
  }
  const res = await api.get(
    `/api/user/admin/affiliate/withdrawals?${params.toString()}`
  )
  return res.data
}

export async function getAdminAffiliateTotalRanking(
  page: number,
  pageSize: number,
  keyword?: string
): Promise<AdminAffiliateTotalRankingResponse> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
  })
  if (keyword) params.append('keyword', keyword)
  const res = await api.get(
    `/api/user/admin/affiliate/total-ranking?${params.toString()}`
  )
  return res.data
}

export async function getAffiliateInvitationRewards(
  page: number,
  pageSize: number,
  keyword?: string,
  status?: string
): Promise<AffiliateInvitationRewardResponse> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
  })
  if (keyword) params.append('keyword', keyword)
  if (status) params.append('status', status)
  const res = await api.get(`/api/user/aff/rewards?${params.toString()}`)
  return res.data
}

export async function reviewAffiliateInvitationReward(
  id: number,
  payload: AffiliateInvitationRewardReviewRequest
): Promise<ApiResponse<unknown>> {
  const res = await api.post(`/api/user/aff/rewards/${id}/review`, payload)
  return res.data
}

export async function getAdminAffiliateSettings(): Promise<AffiliateSettingsResponse> {
  const res = await api.get('/api/user/admin/affiliate/settings')
  return res.data
}

export async function updateAdminAffiliateSettings(
  request: AffiliateSettings
): Promise<AffiliateSettingsResponse> {
  const res = await api.put('/api/user/admin/affiliate/settings', request)
  return res.data
}

export async function reviewAdminAffiliateWithdrawal(
  id: number,
  payload: {
    status: 'approved' | 'rejected' | 'paid' | 'partial'
    paid_amount?: number
    review_note?: string
  }
): Promise<AffiliateWithdrawResponse> {
  const res = await api.post(
    `/api/user/admin/affiliate/withdrawals/${id}/review`,
    payload
  )
  return res.data
}

/**
 * Get billing history for current user
 */
export async function getUserBillingHistory(
  page: number,
  pageSize: number,
  keyword?: string
): Promise<ApiResponse<BillingHistoryResponse>> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
    include_redemptions: 'true',
  })
  if (keyword) {
    params.append('keyword', keyword)
  }
  const res = await api.get(`/api/user/topup/self?${params.toString()}`)
  return res.data
}

/**
 * Get billing history for all users (admin only)
 */
export async function getAllBillingHistory(
  page: number,
  pageSize: number,
  keyword?: string
): Promise<ApiResponse<BillingHistoryResponse>> {
  const params = new URLSearchParams({
    p: page.toString(),
    page_size: pageSize.toString(),
    include_redemptions: 'true',
  })
  if (keyword) {
    params.append('keyword', keyword)
  }
  const res = await api.get(`/api/user/topup?${params.toString()}`)
  return res.data
}

export async function getBillingStats(): Promise<
  ApiResponse<BillingStatsResponse>
> {
  const res = await api.get('/api/user/topup/stats')
  return res.data
}

export async function clearOldPendingTopups(): Promise<
  ApiResponse<{ deleted: number }>
> {
  const res = await api.delete('/api/user/topup/pending_old')
  return res.data
}

/**
 * Complete a pending order (admin only)
 */
export async function completeOrder(
  request: CompleteOrderRequest
): Promise<ApiResponse> {
  const res = await api.post('/api/user/topup/complete', request)
  return res.data
}

export async function getRefundQuote(
  tradeNo: string
): Promise<import('./types').RefundQuote> {
  const res = await api.get('/api/user/topup/refund/quote', {
    params: { trade_no: tradeNo },
  })
  if (!res.data.success) {
    throw new Error(res.data.message)
  }
  return res.data.data
}

export async function getRefundHistory(
  tradeNo: string
): Promise<import('./types').RefundRecord[]> {
  const res = await api.get('/api/user/topup/refunds', {
    params: { trade_no: tradeNo },
  })
  if (!res.data.success) {
    throw new Error(res.data.message)
  }
  return res.data.data
}

export async function recordRefund(payload: {
  trade_no: string
  amount: string
  reason: string
  request_id: string
}): Promise<import('./types').RefundRecord> {
  const res = await api.post('/api/user/topup/refund', payload)
  if (!res.data.success) {
    throw new Error(res.data.message)
  }
  return res.data.data
}
