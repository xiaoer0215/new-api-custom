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
import { SystemBehaviorSection } from '../general/system-behavior-section'
import { EmailSettingsSection } from '../integrations/email-settings-section'
import { MonitoringSettingsSection } from '../integrations/monitoring-settings-section'
import { WorkerSettingsSection } from '../integrations/worker-settings-section'
import { CustomUpdateSection } from '../maintenance/custom-update-section'
import { LogSettingsSection } from '../maintenance/log-settings-section'
import { PerformanceSection } from '../maintenance/performance-section'
import { UpdateCheckerSection } from '../maintenance/update-checker-section'
import type { OperationsSettings } from '../types'
import { createSectionRegistry } from '../utils/section-registry'
import { InterfacePaymentSection } from './interface-payment-section'
import { MemberUpgradeSettingsSection } from './member-upgrade-section'

const OPERATIONS_SECTIONS = [
  {
    id: 'behavior',
    titleKey: 'System Behavior',
    build: (settings: OperationsSettings) => (
      <>
        <SystemBehaviorSection
          defaultValues={{
            DefaultCollapseSidebar: settings.DefaultCollapseSidebar,
            DemoSiteEnabled: settings.DemoSiteEnabled,
            SelfUseModeEnabled: settings.SelfUseModeEnabled,
            HideLanguageSwitcher: settings.HideLanguageSwitcher,
            ShowProfilePasswordSetup: settings.ShowProfilePasswordSetup,
            WebRegionRestrictionEnabled: settings.WebRegionRestrictionEnabled,
            WebRegionRestrictedCountries: settings.WebRegionRestrictedCountries,
          }}
        />
        <InterfacePaymentSection
          languageOnly
          defaultValues={{
            ForceLanguageEnabled: settings.ForceLanguageEnabled,
            ForcedLanguage: settings.ForcedLanguage || 'en',
            HideSimplifiedChineseLanguage:
              settings.HideSimplifiedChineseLanguage,
            HideLanguageFromUserID: settings.HideLanguageFromUserID || '',
            HideLanguageOption: settings.HideLanguageOption || '',
            BrowserTranslateDisabled: settings.BrowserTranslateDisabled ?? true,
            TelegramGroupEnabled: settings.TelegramGroupEnabled,
            TelegramGroupURL: settings.TelegramGroupURL || '',
            TelegramGroupText: settings.TelegramGroupText || '',
            PauseAPICallEnabled: settings.PauseAPICallEnabled,
            AllowedCallbackDomains: settings.AllowedCallbackDomains || '',
            ProcessingFeeThreshold:
              settings['payment_setting.processing_fee_threshold'] ?? 0,
            ProcessingFeeMethods:
              settings['payment_setting.processing_fee_methods'] ?? '[]',
            ProcessingFeeTiers:
              settings['payment_setting.processing_fee_tiers'] ?? '[]',
            DeductFeeModeEnabled:
              settings['payment_setting.deduct_fee_mode_enabled'] ?? false,
            DeductFeeModeStartUserID:
              settings['payment_setting.deduct_fee_mode_start_user_id'] ?? 0,
            DeductFeeModeWhitelistIDs:
              settings['payment_setting.deduct_fee_mode_whitelist_ids'] ?? '',
            DeductFeeModeHiddenMethods:
              settings['payment_setting.deduct_fee_mode_hidden_methods'] ??
              '[]',
          }}
        />
      </>
    ),
  },
  {
    id: 'member-upgrade',
    titleKey: 'PRO Upgrade',
    build: (settings: OperationsSettings) => (
      <MemberUpgradeSettingsSection
        defaultValues={{
          MemberUpgradeEnabled: settings.MemberUpgradeEnabled,
          MemberUpgradeAdminOnly: settings.MemberUpgradeAdminOnly,
          MemberUpgradeFAQ: settings.MemberUpgradeFAQ,
          MemberUpgradeFAQZh:
            settings.MemberUpgradeFAQZh || settings.MemberUpgradeFAQ,
          MemberUpgradeFAQZhTW:
            settings.MemberUpgradeFAQZhTW || settings.MemberUpgradeFAQ,
          MemberUpgradeFAQEn:
            settings.MemberUpgradeFAQEn || settings.MemberUpgradeFAQ,
          MemberUpgradeBenefitsZh: settings.MemberUpgradeBenefitsZh,
          MemberUpgradeBenefitsZhTW: settings.MemberUpgradeBenefitsZhTW,
          MemberUpgradeBenefitsEn: settings.MemberUpgradeBenefitsEn,
          MemberBalanceConversionEnabled:
            settings.MemberBalanceConversionEnabled,
          MemberBalanceConversionTitle: settings.MemberBalanceConversionTitle,
          MemberBalanceConversionContent:
            settings.MemberBalanceConversionContent,
          MemberBalanceConversionTitleZh:
            settings.MemberBalanceConversionTitleZh ||
            settings.MemberBalanceConversionTitle,
          MemberBalanceConversionContentZh:
            settings.MemberBalanceConversionContentZh ||
            settings.MemberBalanceConversionContent,
          MemberBalanceConversionTitleZhTW:
            settings.MemberBalanceConversionTitleZhTW ||
            settings.MemberBalanceConversionTitle,
          MemberBalanceConversionContentZhTW:
            settings.MemberBalanceConversionContentZhTW ||
            settings.MemberBalanceConversionContent,
          MemberBalanceConversionTitleEn:
            settings.MemberBalanceConversionTitleEn ||
            settings.MemberBalanceConversionTitle,
          MemberBalanceConversionContentEn:
            settings.MemberBalanceConversionContentEn ||
            settings.MemberBalanceConversionContent,
        }}
      />
    ),
  },
  {
    id: 'alerts',
    titleKey: 'Monitoring & Alerts',
    build: (settings: OperationsSettings) => (
      <MonitoringSettingsSection
        defaultValues={{
          'perf_metrics_setting.enabled':
            settings['perf_metrics_setting.enabled'] ?? true,
          'perf_metrics_setting.flush_interval':
            settings['perf_metrics_setting.flush_interval'] ?? 5,
          'perf_metrics_setting.bucket_time':
            settings['perf_metrics_setting.bucket_time'] ?? 'hour',
          'perf_metrics_setting.retention_days':
            settings['perf_metrics_setting.retention_days'] ?? 0,
        }}
      />
    ),
  },
  {
    id: 'email',
    titleKey: 'SMTP Email',
    build: (settings: OperationsSettings) => (
      <EmailSettingsSection
        defaultValues={{
          EmailProvider: settings.EmailProvider ?? 'smtp',
          ResendApiKey: settings.ResendApiKey ?? '',
          ResendKeyConfigured: settings.ResendKeyConfigured ?? false,
          ResendFrom: settings.ResendFrom ?? '',
          QuotaRemindEnabled: settings.QuotaRemindEnabled ?? true,
          QuotaTimeWarning30mEnabled:
            settings.QuotaTimeWarning30mEnabled ?? true,
          QuotaTimeWarning10mEnabled:
            settings.QuotaTimeWarning10mEnabled ?? true,
          QuotaRemindThreshold: settings.QuotaRemindThreshold,
          SMTPServer: settings.SMTPServer,
          SMTPPort: settings.SMTPPort,
          SMTPAccount: settings.SMTPAccount,
          SMTPFrom: settings.SMTPFrom,
          SMTPToken: settings.SMTPToken,
          SMTPSSLEnabled: settings.SMTPSSLEnabled,
          SMTPStartTLSEnabled: settings.SMTPStartTLSEnabled,
          SMTPInsecureSkipVerify: settings.SMTPInsecureSkipVerify,
          SMTPForceAuthLogin: settings.SMTPForceAuthLogin,
        }}
      />
    ),
  },
  {
    id: 'worker',
    titleKey: 'Worker Proxy',
    build: (settings: OperationsSettings) => (
      <WorkerSettingsSection
        defaultValues={{
          WorkerUrl: settings.WorkerUrl,
          WorkerValidKey: settings.WorkerValidKey,
          WorkerAllowHttpImageRequestEnabled:
            settings.WorkerAllowHttpImageRequestEnabled,
        }}
      />
    ),
  },
  {
    id: 'logs',
    titleKey: 'Log Maintenance',
    build: (settings: OperationsSettings) => (
      <LogSettingsSection
        defaultConsumeEnabled={Boolean(settings.LogConsumeEnabled)}
        defaultErrorEnabled={Boolean(settings.ErrorLogEnabled)}
        defaultValues={{
          'log_setting.user_export_enabled':
            settings['log_setting.user_export_enabled'] ?? true,
          'log_setting.max_range_days':
            settings['log_setting.max_range_days'] ?? 30,
          'system_task_setting.retention_days':
            settings['system_task_setting.retention_days'] ?? 30,
        }}
      />
    ),
  },
  {
    id: 'performance',
    titleKey: 'Performance',
    build: (settings: OperationsSettings) => (
      <PerformanceSection
        defaultValues={{
          'performance_setting.disk_cache_enabled':
            settings['performance_setting.disk_cache_enabled'] ?? false,
          'performance_setting.disk_cache_threshold_mb':
            settings['performance_setting.disk_cache_threshold_mb'] ?? 10,
          'performance_setting.disk_cache_max_size_mb':
            settings['performance_setting.disk_cache_max_size_mb'] ?? 1024,
          'performance_setting.disk_cache_path':
            settings['performance_setting.disk_cache_path'] ?? '',
          'performance_setting.monitor_enabled':
            settings['performance_setting.monitor_enabled'] ?? false,
          'performance_setting.monitor_cpu_threshold':
            settings['performance_setting.monitor_cpu_threshold'] ?? 90,
          'performance_setting.monitor_memory_threshold':
            settings['performance_setting.monitor_memory_threshold'] ?? 90,
          'performance_setting.monitor_disk_threshold':
            settings['performance_setting.monitor_disk_threshold'] ?? 95,
        }}
      />
    ),
  },
  {
    id: 'update-checker',
    titleKey: 'System maintenance',
    build: (
      _settings: OperationsSettings,
      currentVersion?: string | null,
      startTime?: number | null
    ) => (
      <UpdateCheckerSection
        currentVersion={currentVersion}
        startTime={startTime}
      />
    ),
  },
  {
    id: 'custom-update',
    titleKey: 'Custom update channel',
    build: () => <CustomUpdateSection />,
  },
] as const

export type OperationsSectionId = (typeof OPERATIONS_SECTIONS)[number]['id']

const operationsRegistry = createSectionRegistry<
  OperationsSectionId,
  OperationsSettings,
  [string | null | undefined, number | null | undefined]
>({
  sections: OPERATIONS_SECTIONS,
  defaultSection: 'behavior',
  basePath: '/system-settings/operations',
  urlStyle: 'path',
})

export const OPERATIONS_SECTION_IDS = operationsRegistry.sectionIds
export const OPERATIONS_DEFAULT_SECTION = operationsRegistry.defaultSection
export const getOperationsSectionNavItems =
  operationsRegistry.getSectionNavItems
export const getOperationsSectionContent = operationsRegistry.getSectionContent
export const getOperationsSectionMeta = operationsRegistry.getSectionMeta
