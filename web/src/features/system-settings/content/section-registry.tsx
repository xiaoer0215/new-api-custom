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
import type { ContentSettings } from '../types'
import { createSectionRegistry } from '../utils/section-registry'
import { AnnouncementsSection } from './announcements-section'
import { ApiEndpointsSection } from './api-endpoints-section'
import { ApiInfoSection } from './api-info-section'
import { ChatSettingsSection } from './chat-settings-section'
import { ContactSection } from './contact-section'
import { DashboardSection } from './dashboard-section'
import { DrawingSettingsSection } from './drawing-settings-section'
import { FAQSection } from './faq-section'
import { StatusBoardSection } from './status-board-section'
import { StatusPageSection } from './status-page-section'
import { TopNoticeSection } from './top-notice-section'
import { UptimeKumaSection } from './uptime-kuma-section'

/**
 * Validate and coerce DataExportDefaultTime to a safe value
 */
function validateDataExportDefaultTime(value: string): 'week' | 'hour' | 'day' {
  if (value === 'week' || value === 'hour' || value === 'day') {
    return value
  }
  // Default to 'hour' if value is unexpected
  return 'hour'
}

const CONTENT_SECTIONS = [
  {
    id: 'dashboard',
    titleKey: 'Data Dashboard',
    build: (settings: ContentSettings) => (
      <DashboardSection
        defaultValues={{
          DataExportEnabled: settings.DataExportEnabled,
          DataExportInterval: settings.DataExportInterval,
          DataExportDefaultTime: validateDataExportDefaultTime(
            settings.DataExportDefaultTime
          ),
        }}
      />
    ),
  },
  {
    id: 'contact',
    titleKey: 'Contact Panel',
    build: (settings: ContentSettings) => (
      <ContactSection
        values={{
          contact_methods: settings['console_setting.contact_methods'],
          contact_enabled: settings['console_setting.contact_enabled'],
          contact_image: settings['console_setting.contact_image'],
          contact_title: settings['console_setting.contact_title'],
          contact_title_zh_tw: settings['console_setting.contact_title_zh_tw'],
          contact_caption: settings['console_setting.contact_caption'],
          contact_caption_zh_tw:
            settings['console_setting.contact_caption_zh_tw'],
          contact2_enabled: settings['console_setting.contact2_enabled'],
          contact_image2: settings['console_setting.contact_image2'],
          contact_title2: settings['console_setting.contact_title2'],
          contact2_title_zh_tw:
            settings['console_setting.contact2_title_zh_tw'],
          contact_caption2: settings['console_setting.contact_caption2'],
          contact2_caption_zh_tw:
            settings['console_setting.contact2_caption_zh_tw'],
        }}
      />
    ),
  },
  {
    id: 'announcements',
    titleKey: 'Announcements',
    build: (settings: ContentSettings) => (
      <AnnouncementsSection
        enabled={settings['console_setting.announcements_enabled']}
        data={settings['console_setting.announcements']}
        dataEn={settings['console_setting.announcements_en']}
        dataZhTw={settings['console_setting.announcements_zh_tw']}
      />
    ),
  },
  {
    id: 'top-notice',
    titleKey: 'Top Notice',
    build: (settings: ContentSettings) => (
      <TopNoticeSection
        enabled={settings['console_setting.top_notice_enabled']}
        data={settings['console_setting.top_notice_items']}
        rotationSeconds={
          settings['console_setting.top_notice_rotation_seconds']
        }
      />
    ),
  },
  {
    id: 'api-endpoints',
    titleKey: 'API Endpoints',
    build: (settings: ContentSettings) => (
      <ApiEndpointsSection data={settings['console_setting.api_endpoints']} />
    ),
  },
  {
    id: 'api-info',
    titleKey: 'API Addresses',
    build: (settings: ContentSettings) => (
      <ApiInfoSection
        enabled={settings['console_setting.api_info_enabled']}
        data={settings['console_setting.api_info']}
      />
    ),
  },
  {
    id: 'faq',
    titleKey: 'FAQ',
    build: (settings: ContentSettings) => (
      <FAQSection
        enabled={settings['console_setting.faq_enabled']}
        data={settings['console_setting.faq']}
      />
    ),
  },
  {
    id: 'uptime-kuma',
    titleKey: 'Uptime Kuma',
    build: (settings: ContentSettings) => (
      <UptimeKumaSection
        enabled={settings['console_setting.uptime_kuma_enabled']}
        data={settings['console_setting.uptime_kuma_groups']}
      />
    ),
  },
  {
    id: 'status-board',
    titleKey: 'Public Status Board',
    build: (settings: ContentSettings) => (
      <StatusBoardSection
        data={settings['console_setting.status_board_groups']}
        showOverallSuccessRate={
          settings['console_setting.status_board_show_overall_success_rate']
        }
      />
    ),
  },
  {
    id: 'status-page',
    titleKey: 'Status Page',
    build: (settings: ContentSettings) => (
      <StatusPageSection
        enabled={settings['console_setting.uptime_kuma_enabled']}
        data={settings['console_setting.uptime_kuma_groups']}
      />
    ),
  },
  {
    id: 'chat',
    titleKey: 'Chat Presets',
    build: (settings: ContentSettings) => (
      <ChatSettingsSection
        defaultValue={settings.Chats}
        showAIHelper={settings.ShowAIHelperImport}
        showMagpie={settings.ShowMagpieImport}
        showDownloads={settings.ShowClientDownloads}
      />
    ),
  },
  {
    id: 'drawing',
    titleKey: 'Drawing',
    build: (settings: ContentSettings) => (
      <DrawingSettingsSection
        defaultValues={{
          DrawingEnabled: settings.DrawingEnabled,
          DrawingTokenGroup: settings.DrawingTokenGroup,
          DrawingTokenModels: settings.DrawingTokenModels,
          DrawingDefaultModel: settings.DrawingDefaultModel,
          DrawingCDNMode: settings.DrawingCDNMode,
          DrawingCDNProviders: settings.DrawingCDNProviders,
          MjNotifyEnabled: settings.MjNotifyEnabled,
          MjAccountFilterEnabled: settings.MjAccountFilterEnabled,
          MjForwardUrlEnabled: settings.MjForwardUrlEnabled,
          MjModeClearEnabled: settings.MjModeClearEnabled,
          MjActionCheckSuccessEnabled: settings.MjActionCheckSuccessEnabled,
        }}
      />
    ),
  },
] as const

export type ContentSectionId = (typeof CONTENT_SECTIONS)[number]['id']

const contentRegistry = createSectionRegistry<
  ContentSectionId,
  ContentSettings
>({
  sections: CONTENT_SECTIONS,
  defaultSection: 'dashboard',
  basePath: '/system-settings/content',
  urlStyle: 'path',
})

export const CONTENT_SECTION_IDS = contentRegistry.sectionIds
export const CONTENT_DEFAULT_SECTION = contentRegistry.defaultSection
export const getContentSectionNavItems = contentRegistry.getSectionNavItems
export const getContentSectionContent = contentRegistry.getSectionContent
export const getContentSectionMeta = contentRegistry.getSectionMeta
