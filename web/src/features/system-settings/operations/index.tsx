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
import { useStatus } from '@/hooks/use-status'

import { SettingsPage } from '../components/settings-page'
import type { OperationsSettings } from '../types'
import {
  OPERATIONS_DEFAULT_SECTION,
  getOperationsSectionContent,
  getOperationsSectionMeta,
} from './section-registry.tsx'

const defaultOperationsSettings: OperationsSettings = {
  DefaultCollapseSidebar: false,
  DemoSiteEnabled: false,
  SelfUseModeEnabled: false,
  ForceLanguageEnabled: false,
  ForcedLanguage: 'en',
  HideLanguageSwitcher: false,
  ShowProfilePasswordSetup: true,
  WebRegionRestrictionEnabled: false,
  WebRegionRestrictedCountries: '',
  HideSimplifiedChineseLanguage: false,
  HideLanguageFromUserID: '',
  HideLanguageOption: '',
  BrowserTranslateDisabled: true,
  TelegramGroupEnabled: false,
  TelegramGroupURL: '',
  TelegramGroupText: '',
  PauseAPICallEnabled: false,
  AllowedCallbackDomains: '',
  'payment_setting.processing_fee_threshold': 0,
  'payment_setting.processing_fee_methods': '[]',
  'payment_setting.processing_fee_tiers': '[]',
  'payment_setting.deduct_fee_mode_enabled': false,
  'payment_setting.deduct_fee_mode_start_user_id': 0,
  'payment_setting.deduct_fee_mode_whitelist_ids': '',
  'payment_setting.deduct_fee_mode_hidden_methods': '[]',
  'payment_setting.user_restrictions': '[]',
  MemberUpgradeEnabled: true,
  MemberUpgradeAdminOnly: false,
  MemberUpgradeFAQ: '',
  MemberUpgradeFAQZh: '',
  MemberUpgradeFAQZhTW: '',
  MemberUpgradeFAQEn: '',
  MemberUpgradeBenefitsZh: '[]',
  MemberUpgradeBenefitsZhTW: '[]',
  MemberUpgradeBenefitsEn: '[]',
  MemberBalanceConversionEnabled: true,
  MemberBalanceConversionTitle: '',
  MemberBalanceConversionContent: '',
  MemberBalanceConversionTitleZh: '',
  MemberBalanceConversionContentZh: '',
  MemberBalanceConversionTitleZhTW: '',
  MemberBalanceConversionContentZhTW: '',
  MemberBalanceConversionTitleEn: '',
  MemberBalanceConversionContentEn: '',
  QuotaRemindThreshold: '',
  SMTPServer: '',
  SMTPPort: '',
  SMTPAccount: '',
  SMTPFrom: '',
  SMTPToken: '',
  SMTPSSLEnabled: false,
  EmailProvider: 'smtp',
  ResendApiKey: '',
  ResendKeyConfigured: false,
  ResendFrom: '',
  ResendSenderName: '',
  QuotaRemindEnabled: true,
  QuotaTimeWarning30mEnabled: true,
  QuotaTimeWarning10mEnabled: true,
  SMTPStartTLSEnabled: false,
  SMTPInsecureSkipVerify: false,
  SMTPForceAuthLogin: false,
  WorkerUrl: '',
  WorkerValidKey: '',
  WorkerAllowHttpImageRequestEnabled: false,
  LogConsumeEnabled: false,
  ErrorLogEnabled: false,
  'log_setting.user_export_enabled': true,
  'log_setting.max_range_days': 30,
  'system_task_setting.retention_days': 30,
  'performance_setting.disk_cache_enabled': false,
  'performance_setting.disk_cache_threshold_mb': 10,
  'performance_setting.disk_cache_max_size_mb': 1024,
  'performance_setting.disk_cache_path': '',
  'performance_setting.monitor_enabled': false,
  'performance_setting.monitor_cpu_threshold': 90,
  'performance_setting.monitor_memory_threshold': 90,
  'performance_setting.monitor_disk_threshold': 95,
  'perf_metrics_setting.enabled': true,
  'perf_metrics_setting.flush_interval': 5,
  'perf_metrics_setting.bucket_time': 'hour',
  'perf_metrics_setting.retention_days': 0,
}

export function OperationsSettings() {
  const { status } = useStatus()

  return (
    <SettingsPage
      routePath='/_authenticated/system-settings/operations/$section'
      defaultSettings={defaultOperationsSettings}
      defaultSection={OPERATIONS_DEFAULT_SECTION}
      getSectionContent={getOperationsSectionContent}
      getSectionMeta={getOperationsSectionMeta}
      extraArgs={[
        status?.version as string | undefined,
        status?.start_time as number | null | undefined,
      ]}
      loadingMessage='Loading maintenance settings...'
    />
  )
}
