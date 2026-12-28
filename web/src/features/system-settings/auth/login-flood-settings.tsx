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
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'

import {
  SettingsControlGroup,
  SettingsSwitchField,
} from '../components/settings-form-layout'
import type {
  BotProtectionSettings,
  BotProtectionValues,
} from './bot-protection-config'

type LoginFloodSettingsProps = {
  saving: boolean
  settings: BotProtectionSettings
}

export function LoginFloodSettings(props: LoginFloodSettingsProps) {
  const { t } = useTranslation()
  const { control } = useFormContext<BotProtectionValues>()
  const [enabled, crossIP, challenge, turnstile, site, secret] = useWatch({
    control,
    name: [
      'policy.login_flood_enabled',
      'policy.login_flood_cross_ip',
      'policy.login_flood_auto_challenge',
      'enabled',
      'site_key',
      'secret_key',
    ],
  })
  const disabled =
    props.saving || !enabled || props.settings.floodSupported === false
  const ready =
    turnstile &&
    site.trim() &&
    (props.settings.secret_configured || secret.trim())
  const switches = [
    [
      'policy.login_flood_fast_reject',
      t('Block suspected scripts before checking passwords'),
    ],
    ['policy.login_flood_per_host', t('Protect each domain independently')],
    [
      'policy.login_flood_cross_ip',
      t('Detect suspicious logins across IP addresses'),
    ],
    [
      'policy.login_flood_auto_challenge',
      t('Require Turnstile during a login flood'),
    ],
    ['policy.login_flood_stats_enabled', t('Collect login flood statistics')],
  ] as const
  const limits = [
    ['policy.login_flood_ip_limit', t('Attempts per IP'), 1000],
    [
      'policy.login_flood_ip_window_seconds',
      t('IP rate limit window (seconds)'),
      3600,
    ],
    ['policy.login_flood_threshold', t('Suspicious request threshold'), 10000],
    ['policy.login_flood_window_seconds', t('Counting window (seconds)'), 600],
    [
      'policy.login_flood_recovery_seconds',
      t('Recovery delay (seconds)'),
      86400,
    ],
  ] as const
  return (
    <SettingsControlGroup>
      <FormField
        control={control}
        name='policy.login_flood_enabled'
        render={({ field }) => (
          <SettingsSwitchField
            controlId={field.name}
            checked={field.value}
            onCheckedChange={field.onChange}
            label={t('Credential stuffing protection')}
            disabled={props.saving || props.settings.floodSupported === false}
            className='border-b pb-3'
          />
        )}
      />
      {props.settings.floodSupported === false && (
        <p className='text-sm text-amber-800 dark:text-amber-300' role='status'>
          {t('Update the server to save login flood protection settings.')}
        </p>
      )}
      <div className='grid min-w-0 gap-x-6 md:grid-cols-2'>
        {switches.map(([name, label]) => (
          <FormField
            key={name}
            control={control}
            name={name}
            render={({ field }) => (
              <SettingsSwitchField
                controlId={name}
                label={label}
                checked={field.value}
                onCheckedChange={field.onChange}
                disabled={
                  disabled ||
                  (name === 'policy.login_flood_auto_challenge' && !crossIP)
                }
              />
            )}
          />
        ))}
      </div>
      {enabled &&
        crossIP &&
        challenge &&
        !ready &&
        props.settings.floodSupported !== false && (
          <p
            role='status'
            className='text-sm text-amber-800 dark:text-amber-300'
          >
            {t('Enable and configure Turnstile to use enhanced verification.')}
          </p>
        )}
      <p className='text-muted-foreground text-xs'>
        {t(
          'Only suspicious requests count towards the threshold. The recovery timer restarts each time the threshold is exceeded.'
        )}
      </p>
      <div className='grid min-w-0 items-end gap-4 sm:grid-cols-2 xl:grid-cols-6'>
        {limits.map(([name, label, max]) => (
          <FormField
            key={name}
            control={control}
            name={name}
            render={({ field }) => (
              <FormItem
                className={
                  name.startsWith('policy.login_flood_ip_')
                    ? 'min-w-0 xl:col-span-3'
                    : 'min-w-0 xl:col-span-2'
                }
              >
                <FormLabel>{label}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    value={Number.isFinite(field.value) ? field.value : ''}
                    onChange={(event) =>
                      field.onChange(event.target.valueAsNumber)
                    }
                    type='number'
                    min={1}
                    max={max}
                    step={1}
                    disabled={
                      disabled ||
                      (!crossIP && !name.startsWith('policy.login_flood_ip_'))
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        ))}
      </div>
      <FormField
        control={control}
        name='policy.login_flood_excluded_hosts'
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('Excluded domains')}</FormLabel>
            <FormControl>
              <Textarea
                {...field}
                value={field.value.join('\n')}
                onChange={(event) =>
                  field.onChange(event.target.value.split('\n'))
                }
                spellCheck={false}
                disabled={disabled}
              />
            </FormControl>
            <FormDescription className='text-xs'>
              {t('Enter one domain per line without a protocol, port or path.')}
            </FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
    </SettingsControlGroup>
  )
}

export function LoginFloodStats(props: { settings: BotProtectionSettings }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n?.language)
  const { policy, login_flood_stats: hosts } = props.settings
  const verificationEnabled =
    policy.login_flood_auto_challenge &&
    props.settings.enabled &&
    props.settings.secret_configured &&
    Boolean(props.settings.site_key)
  if (
    !policy.login_flood_enabled ||
    !policy.login_flood_stats_enabled ||
    props.settings.floodSupported === false
  ) {
    return null
  }
  if (!hosts?.length) {
    return (
      <p className='text-muted-foreground text-sm'>
        {t('No login activity recorded yet')}
      </p>
    )
  }

  return (
    <ul
      className='max-h-80 min-w-0 divide-y overflow-y-auto'
      aria-label={t('Login flood protection')}
    >
      {hosts.map((entry) => (
        <li key={entry.host} className='space-y-2 py-3'>
          <div className='flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm'>
            <span className='font-medium wrap-anywhere'>
              {entry.host === '*' ? t('All domains') : entry.host}
            </span>
            {entry.active ? (
              <span className='rounded-sm bg-amber-100 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200'>
                {verificationEnabled
                  ? t('Enhanced verification')
                  : t('Suspicious activity detected')}
                {entry.active_until > 0 && (
                  <time
                    dateTime={new Date(entry.active_until * 1000).toISOString()}
                  >
                    {' · '}
                    {t('Recovery at {{time}}', {
                      time: new Date(
                        entry.active_until * 1000
                      ).toLocaleTimeString(locale),
                    })}
                  </time>
                )}
              </span>
            ) : (
              <span className='text-muted-foreground text-xs'>
                {t('Normal')}
              </span>
            )}
          </div>
          <dl className='grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-5'>
            {(
              [
                [t('Login attempts'), entry.attempts],
                [t('Suspicious requests'), entry.suspicious],
                [t('Early rejections'), entry.rejected],
                [t('Login failures'), entry.failed_credentials],
                [t('Challenges'), entry.challenges],
              ] as const
            ).map(([label, value]) => (
              <div
                key={label}
                className='flex min-w-0 justify-between gap-2 sm:block'
              >
                <dt className='text-muted-foreground wrap-anywhere'>{label}</dt>
                <dd className='font-medium tabular-nums'>
                  {value.toLocaleString(locale)}
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  )
}
