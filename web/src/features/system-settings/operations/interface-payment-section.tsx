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
import { useMemo } from 'react'
import { type Resolver, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

import { IconTelegram } from '@/assets/brand-icons'
import { MultiSelect } from '@/components/multi-select'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { INTERFACE_LANGUAGE_OPTIONS } from '@/i18n/languages'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useResetForm } from '../hooks/use-reset-form'
import { useUpdateOption } from '../hooks/use-update-option'

export type InterfacePaymentFormValues = {
  ForceLanguageEnabled: boolean
  ForcedLanguage: string
  HideSimplifiedChineseLanguage: boolean
  HideLanguageFromUserID: string
  HideLanguageOption: string
  BrowserTranslateDisabled: boolean
  TelegramGroupEnabled: boolean
  TelegramGroupURL: string
  TelegramGroupText: string
  PauseAPICallEnabled: boolean
  AllowedCallbackDomains: string
  ProcessingFeeThreshold: number
  ProcessingFeeMethods: string
  ProcessingFeeTiers: string
  DeductFeeModeEnabled: boolean
  DeductFeeModeStartUserID: number
  DeductFeeModeWhitelistIDs: string
  DeductFeeModeHiddenMethods: string
}
const interfacePaymentSchema = z.object({
  ForceLanguageEnabled: z.boolean(),
  ForcedLanguage: z.string(),
  HideSimplifiedChineseLanguage: z.boolean(),
  HideLanguageFromUserID: z.string(),
  HideLanguageOption: z.string(),
  BrowserTranslateDisabled: z.boolean(),
  TelegramGroupEnabled: z.boolean(),
  TelegramGroupURL: z.string(),
  TelegramGroupText: z.string(),
  PauseAPICallEnabled: z.boolean(),
  AllowedCallbackDomains: z.string(),
  ProcessingFeeThreshold: z.coerce.number(),
  ProcessingFeeMethods: z.string(),
  ProcessingFeeTiers: z.string(),
  DeductFeeModeEnabled: z.boolean(),
  DeductFeeModeStartUserID: z.coerce.number(),
  DeductFeeModeWhitelistIDs: z.string(),
  DeductFeeModeHiddenMethods: z.string(),
})

function normalizeForCompare(values: InterfacePaymentFormValues) {
  return {
    ...values,
    HideLanguageFromUserID: values.HideLanguageFromUserID.trim(),
    HideLanguageOption: values.HideLanguageOption.trim(),
    TelegramGroupURL: values.TelegramGroupURL.trim(),
    TelegramGroupText: values.TelegramGroupText.trim(),
  }
}

type InterfacePaymentSectionProps = {
  defaultValues: InterfacePaymentFormValues
  languageOnly?: boolean
}

export function InterfacePaymentSection(props: InterfacePaymentSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const defaults = useMemo(
    () => normalizeForCompare(props.defaultValues),
    [props.defaultValues]
  )
  const form = useForm<InterfacePaymentFormValues>({
    resolver: zodResolver(
      interfacePaymentSchema
    ) as Resolver<InterfacePaymentFormValues>,
    defaultValues: props.defaultValues,
  })

  useResetForm(form, props.defaultValues)

  const onSubmit = async (data: InterfacePaymentFormValues) => {
    const values = normalizeForCompare(data)
    const updates: { key: string; value: string | boolean | number }[] = []
    const push = (
      key: keyof InterfacePaymentFormValues,
      optionKey?: string
    ) => {
      if (JSON.stringify(values[key]) !== JSON.stringify(defaults[key])) {
        updates.push({
          key: optionKey ?? key,
          value: values[key] as string | boolean | number,
        })
      }
    }

    push('ForceLanguageEnabled')
    push('ForcedLanguage')
    push('HideSimplifiedChineseLanguage')
    push('HideLanguageFromUserID')
    push('HideLanguageOption')
    push('BrowserTranslateDisabled')
    push('TelegramGroupEnabled')
    push('TelegramGroupURL')
    push('TelegramGroupText')
    push('PauseAPICallEnabled')
    if (!props.languageOnly) {
      push('AllowedCallbackDomains')
    }
    push('ProcessingFeeThreshold', 'payment_setting.processing_fee_threshold')
    push('ProcessingFeeMethods', 'payment_setting.processing_fee_methods')
    push('ProcessingFeeTiers', 'payment_setting.processing_fee_tiers')
    push('DeductFeeModeEnabled', 'payment_setting.deduct_fee_mode_enabled')
    push(
      'DeductFeeModeStartUserID',
      'payment_setting.deduct_fee_mode_start_user_id'
    )
    push(
      'DeductFeeModeWhitelistIDs',
      'payment_setting.deduct_fee_mode_whitelist_ids'
    )
    push(
      'DeductFeeModeHiddenMethods',
      'payment_setting.deduct_fee_mode_hidden_methods'
    )

    for (const item of updates) {
      await updateOption.mutateAsync(item)
    }
  }

  return (
    <SettingsSection
      title={t(
        props.languageOnly
          ? 'Language Preferences'
          : 'Interface and payment operations'
      )}
    >
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />

          <FormField
            control={form.control}
            name='ForceLanguageEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Default interface language')}</FormLabel>
                  <FormDescription>
                    {t(
                      'Sets the preferred default language without hiding the language switcher.'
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
            name='ForcedLanguage'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Default language')}</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value='zhCN'>
                      {'\u7b80\u4f53\u4e2d\u6587'}
                    </SelectItem>
                    <SelectItem value='zhTW'>
                      {'\u7e41\u9ad4\u4e2d\u6587'}
                    </SelectItem>
                    <SelectItem value='en'>English</SelectItem>
                    <SelectItem value='fr'>
                      {'\u0046\u0072\u0061\u006e\u00e7\u0061\u0069\u0073'}
                    </SelectItem>
                    <SelectItem value='ja'>{'\u65e5\u672c\u8a9e'}</SelectItem>
                    <SelectItem value='ru'>
                      {'\u0420\u0443\u0441\u0441\u043a\u0438\u0439'}
                    </SelectItem>
                    <SelectItem value='vi'>
                      {
                        '\u0054\u0069\u1ebf\u006e\u0067\u0020\u0056\u0069\u1ec7\u0074'
                      }
                    </SelectItem>
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />

          <div className='grid gap-3 md:grid-cols-2'>
            <FormField
              control={form.control}
              name='HideSimplifiedChineseLanguage'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Hide Simplified Chinese option')}</FormLabel>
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
          </div>

          <FormField
            control={form.control}
            name='BrowserTranslateDisabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Disable browser translation')}</FormLabel>
                  <FormDescription>
                    {t(
                      'When enabled, browser translation tools will not translate this page.'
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

          <div className='grid gap-3 md:grid-cols-2'>
            <FormField
              control={form.control}
              name='HideLanguageFromUserID'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Hide languages from user ID')}</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder='1000' />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='HideLanguageOption'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Hidden language codes')}</FormLabel>
                  <FormControl>
                    <MultiSelect
                      options={INTERFACE_LANGUAGE_OPTIONS.map((lang) => ({
                        value: lang.code,
                        label: `${lang.label} (${lang.code})`,
                      }))}
                      selected={field.value
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean)}
                      onChange={(values) => field.onChange(values.join(','))}
                      placeholder={t('Select hidden languages...')}
                    />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Comma-separated language codes. Applies only to users whose ID is greater than or equal to the configured ID.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <>
            <FormField
              control={form.control}
              name='TelegramGroupEnabled'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Show Telegram group entry')}</FormLabel>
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
            <div className='grid gap-3 md:grid-cols-2'>
              <FormField
                control={form.control}
                name='TelegramGroupURL'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Telegram group URL')}</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder='https://t.me/example' />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='TelegramGroupText'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Telegram group text')}</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder='Join Telegram' />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className='bg-muted/20 flex items-center gap-3 rounded-lg border p-3'>
              <div className='text-muted-foreground text-sm'>
                {t('Preview')}
              </div>
              <button
                type='button'
                className='inline-flex h-9 items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-4 text-sm font-medium text-sky-700 shadow-sm'
              >
                <span className='inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-white'>
                  <IconTelegram className='size-3.5' />
                </span>
                <span>
                  {form.watch('TelegramGroupText') || t('Join Telegram')}
                </span>
              </button>
            </div>

            <FormField
              control={form.control}
              name='PauseAPICallEnabled'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Pause API calls')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Temporarily blocks token-based API requests while keeping the dashboard available.'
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
          </>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
