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
import { LoginFloodSettings, LoginFloodStats } from './login-flood-settings'

const switches = [
  ['enabled', 'Enable Turnstile'],
  ['policy.login_register', 'Verify login and registration'],
  ['policy.login_rate_limit_enabled', 'Limit password login attempts'],
  ['policy.login_concurrency_enabled', 'Limit concurrent password logins'],
  [
    'policy.login_failure_challenge_enabled',
    'Require Turnstile after repeated failed logins',
  ],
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
  [
    'policy.login_rate_limit_requests',
    'Password login: maximum attempts',
    1,
    1000,
  ],
  [
    'policy.login_rate_limit_seconds',
    'Password login: rate limit window (seconds)',
    1,
    86400,
  ],
  [
    'policy.login_max_concurrency',
    'Password login: maximum concurrent validations',
    1,
    256,
  ],
  ['policy.login_failure_threshold', 'Failed logins before Turnstile', 1, 100],
  [
    'policy.login_failure_window_seconds',
    'Failed login counting window (seconds)',
    1,
    86400,
  ],
] as const

export function BotProtectionSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['bot-protection-settings'],
    queryFn: getBotProtectionSettings,
    refetchInterval: 15000,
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
    if (query.data && !form.formState.isDirty) {
      form.reset({ ...query.data, secret_key: '' })
    }
  }, [query.data, form, form.formState.isDirty])
  const onSubmit = (values: BotProtectionValues) => {
    if (!query.data || mutation.isPending) return
    if (query.data.floodSupported === false) {
      toast.error(
        t('Update the server to save login flood protection settings.')
      )
      return
    }
    if (values.policy.login_failure_challenge_enabled && !values.enabled) {
      toast.error(
        t(
          'Enable and configure Turnstile before enabling the failed-login challenge'
        )
      )
      return
    }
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
                'Turnstile is controlled by the master switch. When login and registration verification is enabled, every login and registration requires verification. When it is disabled, the failed-login challenge can require verification after its threshold.'
              )}
            </p>
            <p>
              {t(
                'Login rate limits and failed-login counters are shared across instances when Redis is enabled. Without Redis, they are local to this process. Login requests are aggregated by client IP, so users sharing an exit IP share the limit. The password verification concurrency cap and statistics are process-wide, and statistics reset when the process restarts.'
              )}
            </p>
            <p>
              {t(
                'For Cloudflare, set TRUSTED_PROXIES to the actual proxy addresses. The reverse proxy must overwrite X-Forwarded-For with the client IP from CF-Connecting-IP. The app trusts forwarded addresses only from configured proxies.'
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
          <LoginFloodSettings
            settings={query.data}
            saving={mutation.isPending}
          />
          <section
            className='space-y-3 rounded-lg border p-4'
            aria-label={t('Login protection statistics')}
          >
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <h3 className='text-sm font-medium'>
                {t('Login protection statistics')}
              </h3>
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                {t('Refresh')}
              </Button>
            </div>
            <dl className='grid grid-cols-2 gap-3 text-sm md:grid-cols-3'>
              {[
                [
                  'Failed credential attempts',
                  query.data?.login_stats?.failed_credentials,
                ],
                [
                  'Login requests rate limited',
                  query.data?.login_stats?.rate_limited,
                ],
                [
                  'Concurrent login requests rejected',
                  query.data?.login_stats?.concurrency_limited,
                ],
                [
                  'Turnstile challenges required',
                  query.data?.login_stats?.challenge_required,
                ],
                [
                  'Turnstile challenges rejected',
                  query.data?.login_stats?.challenge_rejected,
                ],
                [
                  'Active password validations',
                  query.data?.login_stats?.active_validations,
                ],
              ].map(([label, value]) => (
                <div
                  key={String(label)}
                  className='bg-muted/50 rounded-md px-3 py-2'
                >
                  <dt className='text-muted-foreground'>{t(String(label))}</dt>
                  <dd className='mt-1 font-semibold tabular-nums'>
                    {value ?? '—'}
                  </dd>
                </div>
              ))}
            </dl>
            <LoginFloodStats settings={query.data} />
          </section>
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
                      value={Number.isFinite(field.value) ? field.value : ''}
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
