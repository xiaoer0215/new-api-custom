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
import { Link } from '@tanstack/react-router'
import { ShieldCheck, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CookieSettingsCard } from '@/components/cookie-consent/settings-card'
import {
  PageNavigation,
  pageNavigationLink,
} from '@/components/layout/components/page-navigation'
import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import {
  CardStaggerContainer,
  CardStaggerItem,
} from '@/components/page-transition'
import { Security } from '@/features/security'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { useStatus } from '@/hooks/use-status'
import { useAuthStore } from '@/stores/auth-store'

import { CheckinCalendarCard } from './components/checkin-calendar-card'
import { LanguagePreferencesCard } from './components/language-preferences-card'
import { ProfileHeader } from './components/profile-header'
import { ProfileSettingsCard } from './components/profile-settings-card'
import { SidebarModulesCard } from './components/sidebar-modules-card'
import { useProfile } from './hooks'
import { PROFILE_CONTENT_FRAME_CLASS } from './layout'

export function AccountSettings({ tab }: { tab?: 'security' }) {
  const { t } = useTranslation()
  const profileVisible = useIsSidebarModuleVisible('/profile')
  const securityVisible = useIsSidebarModuleVisible('/security')
  const securityActive =
    securityVisible && (tab === 'security' || !profileVisible)
  // Sidebar visibility controls navigation. Keep bookmarked preferences accessible.
  if (!securityVisible && !profileVisible) {
    return (
      <SectionPageLayout className={PROFILE_CONTENT_FRAME_CLASS}>
        <SectionPageLayout.Content>
          <Profile />
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }
  return (
    <SectionPageLayout className={PROFILE_CONTENT_FRAME_CLASS}>
      <SectionPageLayout.Breadcrumb>
        <PageNavigation label={t('Settings')}>
          {profileVisible && (
            <Link
              to='/profile'
              search={{}}
              activeOptions={{ exact: true }}
              aria-current={!securityActive ? 'page' : undefined}
              className={pageNavigationLink}
            >
              <UserRound className='size-4 shrink-0' aria-hidden='true' />
              {t('Profile')}
            </Link>
          )}
          {securityVisible && (
            <Link
              to='/profile'
              search={{ tab: 'security' }}
              activeOptions={{ exact: true }}
              aria-current={securityActive ? 'page' : undefined}
              className={pageNavigationLink}
            >
              <ShieldCheck className='size-4 shrink-0' aria-hidden='true' />
              {t('Security & Access')}
            </Link>
          )}
        </PageNavigation>
      </SectionPageLayout.Breadcrumb>
      <SectionPageLayout.Content>
        {securityActive ? <Security /> : <Profile />}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

export function Profile() {
  const { profile, loading, refreshProfile } = useProfile()
  const { status } = useStatus()
  const permissions = useAuthStore((s) => s.auth.user?.permissions)

  const checkinEnabled = status?.checkin_enabled === true
  const isSvip = profile?.group?.trim().toLowerCase() === 'svip'
  const turnstileEnabled = !!(
    status?.turnstile_check &&
    status?.turnstile_site_key &&
    status?.turnstile_scopes?.checkin !== false
  )
  const turnstileSiteKey = status?.turnstile_site_key || ''
  const canConfigureSidebar = permissions?.sidebar_settings !== false
  // Older cached status payloads lack these fields; the site default is on.
  const quotaRemindEnabled = status?.quota_remind_enabled !== false
  const quotaRemindThreshold = status?.quota_remind_threshold ?? 0

  return (
    <CardStaggerContainer
      className={`${PROFILE_CONTENT_FRAME_CLASS} flex flex-col gap-4 sm:gap-5`}
    >
      <CardStaggerItem>
        <ProfileHeader profile={profile} loading={loading} />
      </CardStaggerItem>

      <CardStaggerItem>
        <div className='grid gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(305px,1fr)] xl:items-start'>
          <div className='space-y-4 sm:space-y-5'>
            <ProfileSettingsCard
              profile={profile}
              loading={loading}
              onProfileUpdate={refreshProfile}
              quotaRemindEnabled={quotaRemindEnabled}
              quotaRemindThreshold={quotaRemindThreshold}
            />
            <LanguagePreferencesCard
              profile={profile}
              onProfileUpdate={refreshProfile}
            />
            <CookieSettingsCard />
          </div>

          <div className='space-y-4 sm:space-y-5 xl:sticky xl:top-6'>
            {checkinEnabled && (
              <CheckinCalendarCard
                checkinEnabled={checkinEnabled}
                isSvip={isSvip}
                turnstileEnabled={turnstileEnabled}
                turnstileSiteKey={turnstileSiteKey}
              />
            )}
            {canConfigureSidebar && <SidebarModulesCard />}
          </div>
        </div>
      </CardStaggerItem>
    </CardStaggerContainer>
  )
}
