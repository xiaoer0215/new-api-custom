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
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from '@tanstack/react-router'
import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

import { MultiSelect } from '@/components/multi-select'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormLabel,
  FormItem,
  FormMessage,
} from '@/components/ui/form'
import { Switch } from '@/components/ui/switch'
import { toIntlLocale } from '@/i18n/languages'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useResetForm } from '../hooks/use-reset-form'
import { useUpdateOption } from '../hooks/use-update-option'

const behaviorSchema = z.object({
  DefaultCollapseSidebar: z.boolean(),
  DemoSiteEnabled: z.boolean(),
  SelfUseModeEnabled: z.boolean(),
  HideLanguageSwitcher: z.boolean(),
  ShowProfilePasswordSetup: z.boolean(),
  WebRegionRestrictionEnabled: z.boolean(),
  WebRegionRestrictedCountries: z.string(),
})

const countryCodes =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(
    ' '
  )

type BehaviorFormValues = z.infer<typeof behaviorSchema>

type SystemBehaviorSectionProps = {
  defaultValues: BehaviorFormValues
}

export function SystemBehaviorSection({
  defaultValues,
}: SystemBehaviorSectionProps) {
  const { t, i18n } = useTranslation()
  const updateOption = useUpdateOption()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language) || 'en'
  const countryOptions = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region' })
    const regionNames: Record<string, string> = {
      HK: t('Hong Kong, China'),
      MO: t('Macao, China'),
      TW: t('Taiwan, China'),
    }
    return countryCodes
      .map((code) => ({
        value: code,
        label: `${regionNames[code] ?? names.of(code)} (${code})`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, locale))
  }, [locale, t])

  const form = useForm({
    resolver: zodResolver(behaviorSchema),
    defaultValues,
  })

  useResetForm(form, defaultValues)

  const onSubmit = async (data: BehaviorFormValues) => {
    if (
      data.WebRegionRestrictionEnabled &&
      !data.WebRegionRestrictedCountries
    ) {
      form.setError('WebRegionRestrictedCountries', {
        message: t('Select at least one country or region'),
      })
      return
    }
    const updates = Object.entries(data).filter(
      ([key, value]) => value !== defaultValues[key as keyof BehaviorFormValues]
    )

    // Save the destination policy before enabling it; disable first when turning it off.
    updates.sort(([a], [b]) => {
      const direction = data.WebRegionRestrictionEnabled ? 1 : -1
      return (
        direction *
        (Number(a === 'WebRegionRestrictionEnabled') -
          Number(b === 'WebRegionRestrictionEnabled'))
      )
    })

    for (const [key, value] of updates) {
      await updateOption.mutateAsync({ key, value })
    }
  }

  return (
    <SettingsSection title={t('System Behavior')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />
          <FormField
            control={form.control}
            name='WebRegionRestrictionEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>
                    {t('Restrict website access by region')}
                  </FormLabel>
                  <FormDescription>
                    {t(
                      'Block website pages in selected countries and regions across all domains. Model APIs and uploaded artifacts remain available.'
                    )}
                  </FormDescription>
                  <FormDescription>
                    {t(
                      'Before enabling region restrictions, turn on Cloudflare proxying (orange cloud) for every bound domain and have a trusted reverse proxy forward Cloudflare geolocation. Once restrictions are enabled, requests without trusted region information are blocked, including your own. After verifying the deployment, remove overlapping Nginx region rules.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />
          <FormField
            control={form.control}
            name='WebRegionRestrictedCountries'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Restricted countries and regions')}</FormLabel>
                <FormControl>
                  <MultiSelect
                    searchLabels
                    options={countryOptions}
                    selected={field.value.split(',').filter(Boolean)}
                    onChange={(values) => {
                      field.onChange([...values].sort().join(','))
                    }}
                    placeholder={t('Search countries or region codes')}
                    maxVisibleChips={6}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='DefaultCollapseSidebar'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Default Collapse Sidebar')}</FormLabel>
                  <FormDescription>
                    {t('Sidebar collapsed by default for new users')}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <FormField
            control={form.control}
            name='DemoSiteEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Demo Site Mode')}</FormLabel>
                  <FormDescription>
                    {t('Enable demo mode with limited functionality')}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <FormField
            control={form.control}
            name='SelfUseModeEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Self-Use Mode')}</FormLabel>
                  <FormDescription>
                    {t('Optimize system for self-hosted single-user usage')}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <FormField
            control={form.control}
            name='ShowProfilePasswordSetup'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>
                    {t('Show password setup in account security')}
                  </FormLabel>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />
          <div className='flex flex-wrap items-center justify-between gap-2 text-sm'>
            <span>{t('Show AI Helper in API keys')}</span>
            <Link
              to='/system-settings/content/$section'
              params={{ section: 'chat' }}
              className='text-primary underline'
            >
              {t('Chat Presets')} · {t('Go to settings')}
            </Link>
          </div>
          <FormField
            control={form.control}
            name='HideLanguageSwitcher'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Hide homepage language switcher')}</FormLabel>
                  <FormDescription>
                    {t(
                      'Show the homepage in English without changing the visitor’s saved language. Other pages use the saved language or the site default.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
