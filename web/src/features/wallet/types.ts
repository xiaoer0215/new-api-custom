// ============================================================================
// Wallet Type Definitions
// ============================================================================

/**
 * Generic API response
 */
export interface ApiResponse<T = unknown> {
  success?: boolean
  message?: string
  data?: T
}

/**
 * Standard API response types
 */
export type TopupInfoResponse = ApiResponse<TopupInfo>
export type RedemptionResponse = ApiResponse<number>
export type AmountResponse = ApiResponse<
  | string
  | {
      amount?: number | string
      base_amount?: number | string
      display_amount?: number | string
      fee_amount?: number | string
      exchange_rate?: number | string
      auto_rate?: boolean
      rate_source?: string
    }
>
export type PaymentResponse = ApiResponse<Record<string, unknown>> & {
  url?: string
}
export type StripePaymentResponse = ApiResponse<{ pay_link: string }>
export type AffiliateCodeResponse = ApiResponse<string>
export type AffiliateTransferResponse = ApiResponse
export type AffiliateSummaryResponse = ApiResponse<AffiliateSummary>
export type AffiliateRecordsResponse = ApiResponse<AffiliateRecordList>
export type AffiliateInviteesResponse = ApiResponse<AffiliateInviteeList>
export type AffiliateLeaderboardResponse = ApiResponse<{
  items: AffiliateLeaderboardItem[]
}>
export type AffiliateWithdrawResponse = ApiResponse<AffiliateWithdrawal>
export type AffiliateWithdrawalsResponse = ApiResponse<AffiliateWithdrawalList>
export type AdminAffiliateInviteRelationsResponse =
  ApiResponse<AffiliateInviteeList>
export type AdminAffiliateCommissionRecordsResponse =
  ApiResponse<AdminAffiliateCommissionRecordList>
export type AdminAffiliateWithdrawalsResponse =
  ApiResponse<AffiliateWithdrawalList>
export type AdminAffiliateTotalRankingResponse =
  ApiResponse<AdminAffiliateTotalRankingList>
export type AffiliateSettingsResponse = ApiResponse<AffiliateSettings>
export type AffiliateInvitationRewardResponse =
  ApiResponse<AffiliateInvitationRewardList>
export type CreemPaymentResponse = ApiResponse<{ checkout_url: string }>
export type WaffoPaymentResponse = ApiResponse<
  { payment_url?: string } | string
>
export type WaffoPancakePaymentResponse = ApiResponse<
  | {
      checkout_url?: string
      session_id?: string
      expires_at?: number | string
      order_id?: string
    }
  | string
>

/**
 * Creem product configuration
 */
export interface CreemProduct {
  /** Product display name */
  name: string
  /** Creem product ID */
  productId: string
  /** Product price */
  price: number
  /** Quota amount to credit */
  quota: number
  /** Currency (USD or EUR) */
  currency: 'USD' | 'EUR'
}

/**
 * Creem payment request
 */
export interface CreemPaymentRequest {
  /** Creem product ID */
  product_id: string
  /** Payment method identifier */
  payment_method: 'creem'
}

/**
 * Payment method configuration
 */
export interface PaymentMethod {
  /** Display name of payment method */
  name: string
  /** Payment method type identifier */
  type: string
  /** Optional color for UI display */
  color?: string
  /** Minimum topup amount for this payment method */
  min_topup?: number
  /** Optional icon URL provided by backend (preferred over built-in icons) */
  icon?: string
}

/**
 * Waffo payment method configuration
 */
export interface WaffoPayMethod {
  /** Display name of payment method */
  name: string
  /** Optional icon path */
  icon?: string
  /** Waffo pay method type */
  payMethodType?: string
  /** Waffo pay method name */
  payMethodName?: string
}

/**
 * Topup configuration information
 */
export interface TopupInfo {
  /** Whether online topup is enabled */
  enable_online_topup: boolean
  /** Whether Stripe topup is enabled */
  enable_stripe_topup?: boolean
  /** Available payment methods */
  pay_methods: PaymentMethod[]
  payment_restrictions?: Record<string, { zh?: string; en?: string }>
  /** Minimum topup amount for online topup */
  min_topup: number
  /** Minimum topup amount for Stripe */
  stripe_min_topup: number
  /** Preset amount options */
  amount_options: number[]

  /** Whether redemption is enabled */
  enable_redemption?: boolean
  /** Whether payment compliance has been confirmed */
  payment_compliance_confirmed?: boolean
  /** Discount rates by amount */
  discount: Record<number, number>
  /** Whether online topups are settled as USD 1:1 */
  auto_usd_exchange_rate_enabled?: boolean
  discounted_price?: Record<number, number>
  gift?: Record<number, number>
  custom_discount?: number
  processing_fee_threshold?: number
  processing_fee_amount?: number
  processing_fee_rate?: number
  processing_fee_methods?: string[] | string
  processing_fee_tiers?: Array<Record<string, unknown>> | string
  topup_group_ratio?: number
  topup_group_credit_ratio?: number
  user_group?: string
  /** Optional topup link for purchasing codes */
  topup_link?: string
  /** Whether Creem topup is enabled */
  enable_creem_topup?: boolean
  /** Available Creem products */
  creem_products?: CreemProduct[]
  /** Whether Waffo topup is enabled */
  enable_waffo_topup?: boolean
  /** Available Waffo payment methods */
  waffo_pay_methods?: WaffoPayMethod[]
  /** Minimum topup amount for Waffo */
  waffo_min_topup?: number
  /** Whether Waffo Pancake topup is enabled */
  enable_waffo_pancake_topup?: boolean
  /** Minimum topup amount for Waffo Pancake */
  waffo_pancake_min_topup?: number
  /** Whether affiliate center is enabled */
  affiliate_enabled?: boolean
}

/**
 * Preset amount option with optional discount
 */
export interface PresetAmount {
  /** Preset amount value */
  value: number
  /** Optional discount rate (0-1) */
  discount?: number
}

/**
 * Redemption code request
 */
export interface RedemptionRequest {
  /** Redemption code key */
  key: string
}

/**
 * Payment request parameters
 */
export interface PaymentRequest {
  /** Topup amount */
  amount: number
  /** Payment method identifier */
  payment_method: string
}

/**
 * Waffo payment request parameters
 */
export interface WaffoPaymentRequest {
  /** Topup amount */
  amount: number
  /** Optional server-side Waffo payment method index */
  pay_method_index?: number
}

/**
 * Waffo Pancake payment request parameters
 */
export interface WaffoPancakePaymentRequest {
  /** Topup amount */
  amount: number
}

/**
 * Amount calculation request
 */
export interface AmountRequest {
  /** Topup amount to calculate */
  amount: number
  /** Selected payment method used for processing-fee calculation */
  payment_method?: string
}

/**
 * Affiliate quota transfer request
 */
export interface AffiliateTransferRequest {
  /** Quota amount to transfer */
  quota: number
}

export interface AffiliateWithdrawRequest {
  amount: number
  account_type: string
  account_no: string
  account_name?: string
  note?: string
}

export interface AffiliateCommissionTier {
  level: number
  min_invites: number
  percentage: number
}

export interface AffiliateSummary {
  affiliate_hold_days?: number
  aff_frozen_quota?: number
  aff_debt_quota?: number
  commission_scheme?: string
  first_topup_percentage?: number
  repeat_topup_percentage?: number
  month_commission_quota?: number
  paid_invitees?: number
  daily_commissions?: Array<{ date: string; quota: number }>
  aff_code: string
  aff_count: number
  aff_quota: number
  aff_history_quota: number
  affiliate_commission_percentage: number
  affiliate_commission_tiers: AffiliateCommissionTier[]
  current_affiliate_tier: AffiliateCommissionTier
  next_affiliate_tier?: AffiliateCommissionTier
  current_affiliate_level: number
  remaining_invites_for_next_level: number
  affiliate_transfer_enabled: boolean
  affiliate_withdraw_enabled: boolean
  affiliate_withdraw_balance_enabled?: boolean
  affiliate_withdraw_alipay_enabled?: boolean
  affiliate_withdraw_usdt_enabled?: boolean
  affiliate_min_withdraw_quota: number
  affiliate_withdraw_notice?: string
  affiliate_withdrawing_quota?: number
  affiliate_leaderboard_enabled?: boolean
  affiliate_code_reset_limit?: number
  affiliate_code_reset_count?: number
  affiliate_code_reset_remaining?: number
  affiliate_code_reset_bonus?: number
}

export interface AffiliateRecord {
  state?: 'frozen' | 'available' | 'reversed'
  available_at?: number
  released_at?: number
  original_paid_cents?: number
  reversed_quota?: number
  commission_kind?: 'first' | 'repeat' | ''
  top_up_money?: number
  id: number
  user_id: number
  inviter_id: number
  top_up_id: number
  trade_no: string
  top_up_quota: number
  commission_quota: number
  commission_percentage_snapshot: number
  created_at: number
}

export interface AdminAffiliateRecord extends AffiliateRecord {
  user_username?: string
  user_display_name?: string
  inviter_username?: string
  inviter_display_name?: string
}

export interface AffiliateRecordList {
  items: AffiliateRecord[]
  total: number
}

export interface AffiliateInvitee {
  top_up_money?: number
  commission_quota?: number
  commission_count?: number
  inviter_id: number
  inviter_username?: string
  inviter_display_name?: string
  invitee_id: number
  invitee_username: string
  invitee_display_name?: string
  invitee_email?: string
  invitee_status?: number
  unbound_at?: number
  created_at: number
}

export interface AffiliateInviteeList {
  items: AffiliateInvitee[]
  total: number
}

export interface AffiliateLeaderboardItem {
  inviter_id: number
  inviter_username?: string
  inviter_display_name?: string
  invite_count: number
  top_up_money: number
  commission_quota: number
  commission_count: number
}

export interface AdminAffiliateTotalRankingItem {
  rank: number
  user_id: number
  first_topup_percentage: number
  repeat_topup_percentage: number
  username?: string
  display_name?: string
  invite_count: number
  aff_quota: number
  aff_history_quota: number
  top_up_money: number
  commission_quota: number
  commission_count: number
  withdraw_pending_quota: number
  withdraw_approved_quota: number
  withdraw_paid_quota: number
  withdraw_total_quota: number
  transferred_quota: number
}

export interface AdminAffiliateTotalRankingList {
  items: AdminAffiliateTotalRankingItem[]
  total: number
}

export interface AffiliateSettings {
  affiliate_hold_days?: number
  commission_scheme?: string
  first_topup_percentage?: number
  repeat_topup_percentage?: number
  affiliate_enabled: boolean
  affiliate_user_default_visible: boolean
  affiliate_transfer_enabled: boolean
  affiliate_withdraw_enabled: boolean
  affiliate_withdraw_balance_enabled: boolean
  affiliate_withdraw_alipay_enabled: boolean
  affiliate_withdraw_usdt_enabled: boolean
  affiliate_min_withdraw_quota: number
  affiliate_withdraw_notice?: string
  affiliate_commission_percentage: number
  affiliate_backfill_historical_topup_enabled: boolean
  affiliate_leaderboard_enabled: boolean
  affiliate_code_reset_limit: number
  affiliate_commission_tiers: AffiliateCommissionTier[]
  affiliate_backfilled_count?: number
}

export interface AffiliateWithdrawal {
  id: number
  user_id: number
  amount: number
  paid_amount?: number
  returned_amount?: number
  status: 'pending' | 'approved' | 'rejected' | 'paid' | 'partial'
  account_type: string
  account_no: string
  account_name?: string
  note?: string
  review_note?: string
  reviewer_id?: number
  processed_at?: number
  created_at: number
  updated_at: number
  user_username?: string
  user_display_name?: string
}

export interface AffiliateWithdrawalList {
  items: AffiliateWithdrawal[]
  total: number
}

export interface AdminAffiliateCommissionRecordList {
  items: AdminAffiliateRecord[]
  total: number
}

export interface AffiliateInvitationReward {
  id: number
  inviter_id: number
  invitee_id: number
  inviter_username?: string
  invitee_username?: string
  invitee_display?: string
  invitee_children?: Array<{
    id: number
    inviter_id: number
    invitee_id: number
    invitee_username?: string
    invitee_display?: string
    register_reward_status?: string
    first_topup_reward_status?: string
    created_time?: number
  }>
  invitee_children_count?: number
  register_ip?: string
  register_ip_meta?: {
    type?: string
    label?: string
    provider?: string
  }
  register_device_fingerprint?: string
  register_reward_status?: string
  register_reward_quota?: number
  register_reward_reviewed_at?: number
  register_reward_reject_reason?: string
  first_topup_reward_status?: string
  first_topup_reward_quota?: number
  first_topup_reward_reject_reason?: string
  first_topup_amount?: number
  first_topup_trade_no?: string
  first_topup_payment_method?: string
  first_topup_payment_order_no?: string
  first_topup_payment_account?: string
  first_topup_ip?: string
  first_topup_ip_meta?: {
    type?: string
    label?: string
    provider?: string
  }
  first_topup_device_fingerprint?: string
  first_topup_qualified_at?: number
  first_topup_reviewed_at?: number
  created_time?: number
  same_register_ip_count?: number
  same_register_fingerprint_count?: number
  same_topup_fingerprint_count?: number
  same_device_fingerprint_count?: number
  same_payment_account_count?: number
}

export interface AffiliateInvitationRewardList {
  items: AffiliateInvitationReward[]
  total: number
  page?: number
  page_size?: number
}

export interface AffiliateInvitationRewardReviewRequest {
  review_type: 'register' | 'first_topup'
  action: 'approve' | 'reject'
  reject_reason?: string
}

/**
 * User wallet data
 */
export interface UserWalletData {
  /** User ID */
  id: number
  /** Username */
  username: string
  /** Current quota balance */
  quota: number
  /** Total used quota */
  used_quota: number
  /** Total request count */
  request_count: number
  /** Affiliate quota (pending rewards) */
  aff_quota: number
  /** Total affiliate quota earned (historical) */
  aff_history_quota: number
  /** Number of successful affiliate invites */
  aff_count: number
  /** User group */
  group: string
  /** Account-level restriction set by an administrator */
  access_restricted?: boolean
  block_token_create?: boolean
  block_topup?: boolean
  restriction_message_zh?: string
  restriction_message_zh_tw?: string
  restriction_message_en?: string
}

/**
 * Topup record status
 */
export type TopupStatus = 'success' | 'pending' | 'failed' | 'expired'

/**
 * Topup billing record
 */
export interface TopupRecord {
  record_type?: 'topup' | 'redemption' | 'subscription'
  subscription_plan_title?: string
  credited_quota?: number
  redemption_quota?: number
  redemption_name?: string
  refunded_cents?: number
  refunded_quota?: number
  /** Record ID */
  id: number
  /** User ID */
  user_id: number
  /** Username */
  username?: string
  /** Display name */
  display_name?: string
  /** Email associated with the user */
  email?: string
  /** User's current group */
  user_group?: string
  /** Topup amount (quota) */
  amount: number
  /** Payment amount (actual money paid) */
  money: number
  /** Trade/order number */
  trade_no: string
  /** Payment method type */
  payment_method: string
  /** Payment integration provider */
  payment_provider?: string
  /** Creation timestamp */
  create_time: number
  /** Completion timestamp */
  complete_time?: number
  /** Payment status */
  status: TopupStatus
}

export interface RefundRecord {
  id: number
  trade_no: string
  amount_cents: number
  quota: number
  balance_after: number
  reason: string
  created_at: number
  actor_id: number
}

export interface RefundQuote {
  paid_cents: number
  refunded_cents: number
  max_refund_cents: number
  credited_quota: number
  refunded_quota: number
  balance: number
}

/**
 * Billing history response
 */
export interface BillingHistoryResponse {
  items: TopupRecord[]
  total: number
}

export interface BillingStatsResponse {
  today_income: number
  yesterday_income: number
  unpaid_count: number
}

/**
 * Complete order request (admin only)
 */
export interface CompleteOrderRequest {
  trade_no: string
}
