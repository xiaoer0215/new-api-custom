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
import { parseCurrencyDisplayType } from '@/lib/currency'

import { CheckinSettingsSection } from '../general/checkin-settings-section'
import { PricingSection } from '../general/pricing-section'
import { QuotaSettingsSection } from '../general/quota-settings-section'
import { PaymentSettingsSection } from '../integrations/payment-settings-section'
import { RatioSettingsCard } from '../models/ratio-settings-card'
import type { BillingSettings } from '../types'
import { createSectionRegistry } from '../utils/section-registry'
import { GroupIconSettingsSection } from './group-icon-settings-section'

function parseFeeMethods(value: string): string {
  try {
    const parsed = JSON.parse(value || '[]')
    return Array.isArray(parsed) ? parsed.join(',') : ''
  } catch {
    return ''
  }
}

function parseFeeTiers(value: string) {
  const empty = Array.from({ length: 5 }, () => ({
    start_amount: 0,
    end_amount: 0,
    fixed_fee: 0,
    rate: 0,
  }))
  try {
    const parsed = JSON.parse(value || '[]')
    if (!Array.isArray(parsed)) return empty
    parsed.slice(0, 5).forEach((item, index) => {
      empty[index] = {
        start_amount: Number(item?.start_amount ?? 0),
        end_amount: Number(item?.end_amount ?? 0),
        fixed_fee: Number(item?.fixed_fee ?? 0),
        rate: Number(item?.rate ?? 0),
      }
    })
  } catch {
    return empty
  }
  return empty
}

function parseJsonObject(value: string | undefined, fallback = '{}') {
  return value && value.trim() ? value : fallback
}

function getGroupOptions(settings: BillingSettings) {
  const names = new Set<string>(['default'])
  const sources = [
    settings.GroupRatio,
    settings.TopupGroupRatio,
    settings.UserUsableGroups,
    settings['payment_setting.group_amount_overrides'],
    settings['payment_setting.group_min_topup'],
    settings.TopupGroupCreditRatio,
  ]

  for (const source of sources) {
    try {
      const parsed: unknown = JSON.parse(source || '{}')
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        continue
      for (const name of Object.keys(parsed)) {
        if (name.trim()) names.add(name)
      }
    } catch {
      // Keep the known default group when an optional setting is malformed.
    }
  }

  return [...names].sort((a, b) => a.localeCompare(b))
}

const getModelDefaults = (settings: BillingSettings) => ({
  ModelPrice: settings.ModelPrice,
  ModelRatio: settings.ModelRatio,
  CacheRatio: settings.CacheRatio,
  CreateCacheRatio: settings.CreateCacheRatio,
  CompletionRatio: settings.CompletionRatio,
  ImageRatio: settings.ImageRatio,
  AudioRatio: settings.AudioRatio,
  AudioCompletionRatio: settings.AudioCompletionRatio,
  ExposeRatioEnabled: settings.ExposeRatioEnabled,
  BillingMode: settings['billing_setting.billing_mode'],
  BillingExpr: settings['billing_setting.billing_expr'],
  PluginBillingExpr: settings['billing_setting.plugin_billing_expr'],
})

const getGroupDefaults = (settings: BillingSettings) => ({
  TopupGroupRatio: settings.TopupGroupRatio,
  GroupRatio: settings.GroupRatio,
  GroupRatioDiscounts: settings.GroupRatioDiscounts,
  UserUsableGroups: settings.UserUsableGroups,
  UserGroupDisplayNames: settings.UserGroupDisplayNames,
  GroupGroupRatio: settings.GroupGroupRatio,
  AutoGroups: settings.AutoGroups,
  MaxTokenAutoGroups: settings.MaxTokenAutoGroups,
  DefaultUseAutoGroup: settings.DefaultUseAutoGroup,
  GroupSpecialUsableGroup:
    settings['group_ratio_setting.group_special_usable_group'],
})

const BILLING_SECTIONS = [
  {
    id: 'quota',
    titleKey: 'Quota Settings',
    build: (settings: BillingSettings) => (
      <QuotaSettingsSection
        defaultValues={{
          QuotaForNewUser: settings.QuotaForNewUser,
          QuotaForInviter: settings.QuotaForInviter,
          QuotaForInvitee: settings.QuotaForInvitee,
          TopUpLink: settings.TopUpLink,
          quota_setting: {
            trust_quota_usd: settings['quota_setting.trust_quota_usd'],
            pre_consume_multiplier:
              settings['quota_setting.pre_consume_multiplier'],
            enable_free_model_pre_consume:
              settings['quota_setting.enable_free_model_pre_consume'],
          },
        }}
        complianceConfirmed={
          (settings['payment_setting.compliance_confirmed'] ?? false) &&
          settings['payment_setting.compliance_terms_version'] === 'v1'
        }
      />
    ),
  },
  {
    id: 'currency',
    titleKey: 'Currency & Display',
    build: (settings: BillingSettings) => (
      <PricingSection
        defaultValues={{
          QuotaPerUnit: settings.QuotaPerUnit,
          USDExchangeRate: settings.USDExchangeRate,
          AutoUSDExchangeRateEnabled: settings.AutoUSDExchangeRateEnabled,
          DisplayInCurrencyEnabled: settings.DisplayInCurrencyEnabled,
          DisplayTokenStatEnabled: settings.DisplayTokenStatEnabled,
          general_setting: {
            quota_display_type: parseCurrencyDisplayType(
              settings['general_setting.quota_display_type']
            ),
            custom_currency_symbol:
              settings['general_setting.custom_currency_symbol'] ?? '¤',
            custom_currency_exchange_rate:
              settings['general_setting.custom_currency_exchange_rate'] ?? 1,
          },
        }}
      />
    ),
  },
  {
    id: 'model-pricing',
    titleKey: 'Model Pricing',
    build: (settings: BillingSettings) => (
      <RatioSettingsCard
        titleKey='Model Pricing'
        modelDefaults={getModelDefaults(settings)}
        groupDefaults={getGroupDefaults(settings)}
        toolPricesDefault={settings['tool_price_setting.prices']}
        visibleTabs={['models', 'unset-models', 'tool-prices', 'upstream-sync']}
      />
    ),
  },
  {
    id: 'group-pricing',
    titleKey: 'Group Pricing',
    build: (settings: BillingSettings) => (
      <div className='space-y-6'>
        <RatioSettingsCard
          titleKey='Group Pricing'
          modelDefaults={getModelDefaults(settings)}
          groupDefaults={getGroupDefaults(settings)}
          toolPricesDefault={settings['tool_price_setting.prices']}
          visibleTabs={['groups']}
        />
        <GroupIconSettingsSection
          defaultValues={{
            UserGroupIcons: settings.UserGroupIcons,
            GroupRatio: settings.GroupRatio,
            TopupGroupRatio: settings.TopupGroupRatio,
            UserUsableGroups: settings.UserUsableGroups,
            GroupRatioDiscounts: settings.GroupRatioDiscounts,
            GroupGroupRatio: settings.GroupGroupRatio,
            TopupGroupCreditRatio: settings.TopupGroupCreditRatio,
            UserGroupDisplayNames: settings.UserGroupDisplayNames,
          }}
        />
      </div>
    ),
  },
  {
    id: 'payment',
    titleKey: 'Payment Gateway',
    build: (settings: BillingSettings) => (
      <PaymentSettingsSection
        autoUSDExchangeRateEnabled={settings.AutoUSDExchangeRateEnabled}
        defaultValues={{
          PayAddress: settings.PayAddress,
          EpayId: settings.EpayId,
          EpayKey: settings.EpayKey,
          EpaySignType: settings['payment_setting.epay_sign_type'],
          EpayMerchantPrivateKey:
            settings['payment_setting.epay_merchant_private_key'],
          EpayPlatformPublicKey:
            settings['payment_setting.epay_platform_public_key'],
          Price: settings.Price,
          MinTopUp: settings.MinTopUp,
          CustomCallbackAddress: settings.CustomCallbackAddress,
          AllowedCallbackDomains: settings.AllowedCallbackDomains || '',
          ProcessingFeeThreshold:
            settings['payment_setting.processing_fee_threshold'] ?? 0,
          ProcessingFeeAmount:
            settings['payment_setting.processing_fee_amount'] ?? 0,
          ProcessingFeeRate:
            settings['payment_setting.processing_fee_rate'] ?? 0,
          ProcessingFeeMethods: parseFeeMethods(
            settings['payment_setting.processing_fee_methods'] ?? '[]'
          ),
          ProcessingFeeTiers: parseFeeTiers(
            settings['payment_setting.processing_fee_tiers'] ?? '[]'
          ),
          DeductFeeModeEnabled:
            settings['payment_setting.deduct_fee_mode_enabled'] ?? false,
          DeductFeeModeStartUserID:
            settings['payment_setting.deduct_fee_mode_start_user_id'] ?? 0,
          DeductFeeModeWhitelistIDs:
            settings['payment_setting.deduct_fee_mode_whitelist_ids'] ?? '',
          DeductFeeModeHiddenMethods: parseFeeMethods(
            settings['payment_setting.deduct_fee_mode_hidden_methods'] ?? '[]'
          ),
          UserRestrictions:
            settings['payment_setting.user_restrictions'] ?? '[]',
          PayMethods: settings.PayMethods,
          AmountOptions: settings['payment_setting.amount_options'],
          AmountDiscount: settings['payment_setting.amount_discount'],
          AmountGift: parseJsonObject(settings['payment_setting.amount_gift']),
          GroupAmountOverrides: parseJsonObject(
            settings['payment_setting.group_amount_overrides']
          ),
          GroupMinTopup: parseJsonObject(
            settings['payment_setting.group_min_topup']
          ),
          CustomDiscount: settings['payment_setting.custom_discount'] ?? 0,
          TopupGroupCreditRatio: parseJsonObject(
            settings.TopupGroupCreditRatio
          ),
          StripeApiSecret: settings.StripeApiSecret,
          StripeWebhookSecret: settings.StripeWebhookSecret,
          StripePriceId: settings.StripePriceId,
          StripeUnitPrice: settings.StripeUnitPrice,
          StripeMinTopUp: settings.StripeMinTopUp,
          StripePromotionCodesEnabled: settings.StripePromotionCodesEnabled,
          CreemApiKey: settings.CreemApiKey,
          CreemWebhookSecret: settings.CreemWebhookSecret,
          CreemTestMode: settings.CreemTestMode,
          CreemProducts: settings.CreemProducts,
        }}
        groupOptions={getGroupOptions(settings)}
        waffoDefaultValues={{
          WaffoEnabled: settings.WaffoEnabled ?? false,
          WaffoApiKey: settings.WaffoApiKey ?? '',
          WaffoPrivateKey: settings.WaffoPrivateKey ?? '',
          WaffoPublicCert: settings.WaffoPublicCert ?? '',
          WaffoSandboxPublicCert: settings.WaffoSandboxPublicCert ?? '',
          WaffoSandboxApiKey: settings.WaffoSandboxApiKey ?? '',
          WaffoSandboxPrivateKey: settings.WaffoSandboxPrivateKey ?? '',
          WaffoSandbox: settings.WaffoSandbox ?? false,
          WaffoMerchantId: settings.WaffoMerchantId ?? '',
          WaffoCurrency: settings.WaffoCurrency ?? 'USD',
          WaffoUnitPrice: settings.WaffoUnitPrice ?? 1,
          WaffoMinTopUp: settings.WaffoMinTopUp ?? 1,
          WaffoNotifyUrl: settings.WaffoNotifyUrl ?? '',
          WaffoReturnUrl: settings.WaffoReturnUrl ?? '',
          WaffoPayMethods: settings.WaffoPayMethods ?? '[]',
        }}
        waffoPancakeDefaultValues={{
          WaffoPancakeMerchantID: settings.WaffoPancakeMerchantID ?? '',
          WaffoPancakePrivateKey: settings.WaffoPancakePrivateKey ?? '',
          WaffoPancakeReturnURL: settings.WaffoPancakeReturnURL ?? '',
          WaffoPancakeExchangeRate: settings.WaffoPancakeExchangeRate ?? 1,
          WaffoPancakeAutoExchangeRate:
            settings.WaffoPancakeAutoExchangeRate ?? true,
          WaffoPancakeMinTopUp: settings.WaffoPancakeMinTopUp ?? 1,
        }}
        waffoPancakeProvisionedStoreID={settings.WaffoPancakeStoreID ?? ''}
        waffoPancakeProvisionedProductID={settings.WaffoPancakeProductID ?? ''}
        complianceDefaults={{
          confirmed: settings['payment_setting.compliance_confirmed'] ?? false,
          termsVersion:
            settings['payment_setting.compliance_terms_version'] ?? '',
          confirmedAt: settings['payment_setting.compliance_confirmed_at'] ?? 0,
          confirmedBy: settings['payment_setting.compliance_confirmed_by'] ?? 0,
        }}
      />
    ),
  },
  {
    id: 'checkin',
    titleKey: 'Check-in Rewards',
    build: (settings: BillingSettings) => (
      <CheckinSettingsSection
        defaultValues={{
          enabled: settings['checkin_setting.enabled'],
          minQuota: settings['checkin_setting.min_quota'],
          maxQuota: settings['checkin_setting.max_quota'],
        }}
      />
    ),
  },
] as const

export type BillingSectionId = (typeof BILLING_SECTIONS)[number]['id']

const billingRegistry = createSectionRegistry<
  BillingSectionId,
  BillingSettings
>({
  sections: BILLING_SECTIONS,
  defaultSection: 'quota',
  basePath: '/system-settings/billing',
  urlStyle: 'path',
})

export const BILLING_SECTION_IDS = billingRegistry.sectionIds
export const BILLING_DEFAULT_SECTION = billingRegistry.defaultSection
export const getBillingSectionNavItems = billingRegistry.getSectionNavItems
export const getBillingSectionContent = billingRegistry.getSectionContent
export const getBillingSectionMeta = billingRegistry.getSectionMeta
