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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { handleServerError } from '@/lib/handle-server-error'

import {
  SettingsForm,
  SettingsSwitchField,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import {
  botProtectionSchema,
  defaultBotProtectionValues,
  getBotProtectionSettings,
  saveBotProtectionSettings,
  type BotProtectionValues,
} from './bot-protection-config'

const switches = [
  ['enabled', 'Enable Turnstile'],
  ['policy.login_register', 'Verify login and registration'],
  ['policy.account_security', 'Verify password recovery and account security'],
  ['policy.checkin', 'Verify daily check-in'],
  [
    'policy.rate_limit_enabled',
    'Limit verification emails and password changes',
  ],
  [
    'policy.recovery_guard_enabled',
    'Block recovery involving too many accounts',
  ],
] as const

const numbers = [
  [
    'policy.same_ip_interval_seconds',
    'Same IP: minimum interval (seconds)',
    1,
    3600,
  ],
  ['policy.same_ip_hourly_limit', 'Same IP: requests per rolling hour', 1, 100],
  [
    'policy.changed_ip_interval_seconds',
    'Changed IP: minimum interval (seconds)',
    1,
    3600,
  ],
  [
    'policy.changed_ip_hourly_limit',
    'Changed IP: requests per rolling hour',
    1,
    100,
  ],
  ['policy.recovery_account_limit', 'Recovery: maximum linked accounts', 1, 20],
  [
    'policy.recovery_window_hours',
    'Recovery: account counting window (hours)',
    1,
    168,
  ],
  ['policy.recovery_block_hours', 'Recovery: block duration (hours)', 1, 168],
] as const

export function BotProtectionSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['bot-protection-settings'],
    queryFn: getBotProtectionSettings,
  })
  const form = useForm<BotProtectionValues>({
    resolver: zodResolver(botProtectionSchema),
    defaultValues: defaultBotProtectionValues,
  })
  const mutation = useMutation({
    mutationFn: saveBotProtectionSettings,
    onSuccess: (data) => {
      queryClient.setQueryData(['bot-protection-settings'], data)
      form.reset({ ...data, secret_key: '' })
      localStorage.removeItem('status')
      void queryClient.invalidateQueries({ queryKey: ['system-options'] })
      void queryClient.invalidateQueries({ queryKey: ['status'] })
      toast.success(t('Settings updated successfully'))
    },
    onError: (error) => handleServerError(error),
  })
  useEffect(() => {
    if (query.data) form.reset({ ...query.data, secret_key: '' })
  }, [query.data, form])
  const onSubmit = (values: BotProtectionValues) => {
    if (!query.data || mutation.isPending) return
    if (
      values.enabled &&
      (!values.site_key.trim() ||
        (!query.data.secret_configured && !values.secret_key.trim()))
    ) {
      toast.error(
        t(
          'Configure both Turnstile Site Key and Secret Key before enabling verification'
        )
      )
      return
    }
    mutation.mutate(values)
  }

  if (query.isPending) return <p role='status'>{t('Loading...')}</p>
  if (query.isError) {
    return (
      <div role='alert'>
        <p>{t('Failed to load bot protection settings.')}</p>
        <Button onClick={() => void query.refetch()}>{t('Retry')}</Button>
      </div>
    )
  }

  return (
    <SettingsSection title={t('Bot Protection')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={mutation.isPending}
          />
          <div className='text-muted-foreground space-y-2 rounded-lg border p-4 text-sm'>
            <p>
              {t(
                'The three verification switches use the Turnstile master switch. Rate limits and recovery risk protection work independently.'
              )}
            </p>
            <p>
              {t(
                'A signed browser cookie links requests across IP changes. Clearing cookies, private browsing or another browser creates a new identity; this is not reliable physical-device identification.'
              )}
            </p>
            <p>
              {t(
                'Email sending and credential changes have separate counters. Sends share a counter across purposes. The same target account is also limited across browsers. Existing IP limits still apply.'
              )}
            </p>
            <p>
              {t(
                'Recovery counts distinct submitted email addresses, including unregistered addresses. With a limit of 3, the fourth address blocks recovery for this browser. Linked addresses are masked.'
              )}
            </p>
          </div>
          {switches.map(([name, label]) => (
            <FormField
              key={name}
              control={form.control}
              name={name}
              render={({ field }) => (
                <SettingsSwitchField
                  controlId={name}
                  label={t(label)}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  disabled={mutation.isPending}
                />
              )}
            />
          ))}
          {(['site_key', 'secret_key'] as const).map((name) => (
            <FormField
              key={name}
              control={form.control}
              name={name}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {t(name === 'site_key' ? 'Site Key' : 'Secret Key')}
                  </FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type={name === 'secret_key' ? 'password' : 'text'}
                      autoComplete='new-password'
                      maxLength={256}
                      disabled={mutation.isPending}
                    />
                  </FormControl>
                  {name === 'secret_key' && (
                    <p className='text-muted-foreground text-xs'>
                      {t(
                        query.data?.secret_configured
                          ? 'Secret Key is configured. Leave blank to keep it.'
                          : 'Secret Key has not been configured.'
                      )}
                    </p>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
          ))}
          {numbers.map(([name, label, min, max]) => (
            <FormField
              key={name}
              control={form.control}
              name={name}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t(label)}</FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      min={min}
                      max={max}
                      step={1}
                      {...field}
                      onChange={(event) =>
                        field.onChange(
                          event.target.value === ''
                            ? Number.NaN
                            : Number(event.target.value)
                        )
                      }
                      disabled={mutation.isPending}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          ))}
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
