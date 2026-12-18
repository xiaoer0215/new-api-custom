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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import i18next from 'i18next'
import { toast } from 'sonner'

import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import { updatePasskeyDomains, updateSystemOption } from '../api'
import type { UpdateOptionRequest, UpdatePasskeyDomainsRequest } from '../types'

// Configuration keys that require status refresh
const STATUS_RELATED_KEYS = new Set([
  'legal.user_agreement',
  'legal.privacy_policy',
  'legal.topup_refund_policy',
  'AuthArtworkConfig',
  'SystemName',
  'SystemSubtitle',
  'SystemDescription',
  'SeoKeywords',
  'SeoDescription',
  'HideLanguageSwitcher',
  'ShowProfilePasswordSetup',
  'ShowAIHelperImport',
  'ShowMagpieImport',
  'ShowClientDownloads',
  'ForceLanguageEnabled',
  'ForcedLanguage',
  'HideSimplifiedChineseLanguage',
  'Logo',
  'LogoDark',
  'Favicon',
  'HeaderNavModules',
  'SidebarModulesAdmin',
  'Notice',
  'LogConsumeEnabled',
  'ErrorLogEnabled',
  'log_setting.user_export_enabled',
  'log_setting.max_range_days',
  'QuotaRemindEnabled',
  'QuotaRemindThreshold',
  'passkey.rp_id',
  'passkey.legacy_rp_ids',
  'passkey.origins',
  'QuotaPerUnit',
  'USDExchangeRate',
  'AutoUSDExchangeRateEnabled',
  'DisplayInCurrencyEnabled',
  'DisplayTokenStatEnabled',
  'general_setting.quota_display_type',
  'general_setting.custom_currency_symbol',
  'general_setting.custom_currency_exchange_rate',
  'oidc.display_name',
  'MemberUpgradeEnabled',
  'MemberUpgradeAdminOnly',
  'MemberUpgradeFAQ',
  'MemberUpgradeFAQZh',
  'MemberUpgradeFAQZhTW',
  'MemberUpgradeFAQEn',
  'MemberUpgradeBenefitsZh',
  'MemberUpgradeBenefitsZhTW',
  'MemberUpgradeBenefitsEn',
  'MemberBalanceConversionEnabled',
  'MemberBalanceConversionTitle',
  'MemberBalanceConversionContent',
  'MemberBalanceConversionTitleZh',
  'MemberBalanceConversionContentZh',
  'MemberBalanceConversionTitleZhTW',
  'MemberBalanceConversionContentZhTW',
  'MemberBalanceConversionTitleEn',
  'MemberBalanceConversionContentEn',
  'UserGroupIcons',
  'console_setting.top_notice_enabled',
  'console_setting.announcements_enabled',
  'console_setting.contact_methods',
  'SiteCornerRadius',
  'SiteTheme',
  'console_setting.announcements',
  'console_setting.announcements_en',
  'console_setting.announcements_zh_tw',
  'console_setting.top_notice_items',
  'console_setting.top_notice_rotation_seconds',
  'console_setting.status_board_groups',
  'console_setting.status_board_show_overall_success_rate',
])

export function useUpdateOption() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (request: UpdateOptionRequest) =>
      requireServerSuccess(await updateSystemOption(request)),
    onSuccess: (data, variables) => {
      if (data.success) {
        // Always refresh system-options
        queryClient.invalidateQueries({ queryKey: ['system-options'] })
        if (variables.key.startsWith('legal.')) {
          const documentKey = variables.key
            .slice('legal.'.length)
            .replaceAll('_', '-')
          queryClient.invalidateQueries({ queryKey: [documentKey] })
        }

        // If updating frontend-display-related config, also refresh status
        if (STATUS_RELATED_KEYS.has(variables.key)) {
          queryClient.invalidateQueries({ queryKey: ['status'] })
          try {
            window.localStorage.removeItem('status')
          } catch {
            /* empty */
          }
        }

        toast.success(i18next.t('Setting updated successfully'))
      } else {
        handleServerError(data, i18next.t('Failed to update setting'))
      }
    },
    onError: (error: Error) => {
      handleServerError(error, i18next.t('Failed to update setting'))
    },
  })
}

export function useUpdatePasskeyDomains() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (request: UpdatePasskeyDomainsRequest) => {
      const result = await updatePasskeyDomains(request)
      if (
        result.code === 'PASSKEY_RP_ID_REMOVAL_CONFIRMATION_REQUIRED' &&
        result.data
      ) {
        return result
      }
      return requireServerSuccess(result)
    },
    onSuccess: (result, request) => {
      if (request.preview || !result.success) return
      queryClient.invalidateQueries({ queryKey: ['system-options'] })
      queryClient.invalidateQueries({ queryKey: ['status'] })
      try {
        window.localStorage.removeItem('status')
      } catch {
        /* Storage may be disabled. */
      }
      toast.success(i18next.t('Setting updated successfully'))
    },
    onError: (error: Error) =>
      handleServerError(error, i18next.t('Failed to update setting')),
  })
}
