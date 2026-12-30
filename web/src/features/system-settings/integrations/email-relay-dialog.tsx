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
import { nanoid } from 'nanoid'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { PasswordInput } from '@/components/password-input'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { SettingsSwitchField } from '../components/settings-form-layout'
import type { EmailRelay } from './email-pool-api'

type Props = {
  relay?: EmailRelay
  saving: boolean
  onClose: () => void
  onSave: (relay: EmailRelay) => void
}

function relaySchema(
  previous: EmailRelay | undefined,
  t: (key: string) => string
) {
  const invalid = t('Invalid parameters')
  const number = (min: number, max: number) =>
    z
      .number({ error: invalid })
      .int(invalid)
      .min(min, invalid)
      .max(max, invalid)
  return z
    .object({
      type: z.enum(['smtp', 'cloudflare']),
      enabled: z.boolean(),
      name: z.string().trim().min(1, t('Required')).max(80, invalid),
      from: z
        .string()
        .trim()
        .max(254, invalid)
        .email(t('Enter a valid sender email address')),
      host: z.string().trim().toLowerCase(),
      port: number(1, 65535),
      security: z.enum(['none', 'ssl_tls', 'starttls']),
      username: z.string().trim().max(320, invalid),
      account_id: z.string().trim(),
      secret: z.string().max(2048, invalid),
      priority: number(0, 9999),
      weight: number(1, 100),
      per_minute: number(0, 100000),
      per_hour: number(0, 1000000),
    })
    .superRefine((values, ctx) => {
      const cloudflare = values.type === 'cloudflare'
      if (cloudflare && !/^[a-f0-9]{32}$/i.test(values.account_id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['account_id'],
          message: t('Enter a 32-character Cloudflare account ID.'),
        })
      }
      if (
        !cloudflare &&
        !/^[a-z0-9][a-z0-9.-]{0,252}$/.test(values.host) &&
        !z.ipv6().safeParse(values.host).success
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['host'],
          message: t('Enter a valid SMTP host.'),
        })
      }
      const canReuse =
        previous?.has_secret &&
        previous.type === values.type &&
        (cloudflare
          ? previous.account_id === values.account_id
          : previous.host === values.host &&
            previous.port === values.port &&
            previous.security === values.security &&
            previous.username === values.username)
      if (
        (cloudflare || values.username) &&
        !values.secret.trim() &&
        !canReuse
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['secret'],
          message: t('Enter a credential for this connection.'),
        })
      }
      if (!cloudflare && !values.username && values.secret) {
        ctx.addIssue({
          code: 'custom',
          path: ['username'],
          message: t('Required'),
        })
      }
      if (!cloudflare && values.username && values.security === 'none') {
        ctx.addIssue({
          code: 'custom',
          path: ['security'],
          message: t(
            'Upgrade plaintext SMTP connection with STARTTLS before authentication'
          ),
        })
      }
    })
}

export function EmailRelayDialog(props: Props) {
  const { t } = useTranslation()
  const existing = props.relay
  const schema = relaySchema(existing, t)
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: 'smtp',
      enabled: true,
      name: '',
      from: '',
      host: '',
      port: 587,
      security: 'starttls',
      username: '',
      account_id: '',
      priority: 10,
      weight: 1,
      per_minute: 30,
      per_hour: 300,
      ...existing,
      secret: '',
    },
  })
  const [type, enabled] = useWatch({
    control: form.control,
    name: ['type', 'enabled'],
  })
  const cloudflare = type === 'cloudflare'
  const submit = form.handleSubmit((values) => {
    const { host, port, security, username, secret, account_id, ...common } =
      values
    props.onSave({
      ...common,
      id: existing?.id ?? nanoid(),
      ...(secret ? { secret } : {}),
      ...(cloudflare ? { account_id } : { host, port, security, username }),
    })
  })
  const fields = [
    { name: 'priority', label: t('Priority'), min: 0, max: 9999 },
    { name: 'weight', label: t('Weight'), min: 1, max: 100 },
    { name: 'per_minute', label: t('Emails per minute'), min: 0, max: 100000 },
    { name: 'per_hour', label: t('Emails per hour'), min: 0, max: 1000000 },
  ] as const
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !props.saving) props.onClose()
      }}
    >
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>
            {existing ? t('Edit email channel') : t('Add email channel')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Lower priorities send first. Zero limits use 30 emails per minute and 300 per hour.'
            )}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={submit}
            autoComplete='off'
            noValidate
            className='grid min-w-0 gap-4'
          >
            <fieldset
              disabled={props.saving}
              className='grid min-w-0 items-start gap-3 sm:grid-cols-2'
            >
              <RadioGroup
                value={type}
                disabled={!!existing}
                aria-label={t('Email sending method')}
                className='flex flex-wrap gap-4 sm:col-span-2'
                onValueChange={(value) => {
                  if (value !== 'smtp' && value !== 'cloudflare') return
                  form.setValue('type', value)
                  form.setValue('secret', '')
                  form.resetField('port')
                  form.clearErrors()
                }}
              >
                <Label>
                  <RadioGroupItem value='smtp' />
                  SMTP
                </Label>
                <Label>
                  <RadioGroupItem value='cloudflare' />
                  Cloudflare Email Service
                </Label>
              </RadioGroup>
              {cloudflare && (
                <p className='text-muted-foreground bg-muted rounded-md px-3 py-2 text-xs leading-5 sm:col-span-2'>
                  {t(
                    'Cloudflare Free sends only to verified recipients. Use Workers Paid or keep an SMTP or Resend channel for other recipients.'
                  )}
                </p>
              )}
              <FormField
                control={form.control}
                name='name'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Channel name')}</FormLabel>
                    <FormControl>
                      <Input {...field} maxLength={80} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='from'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Sender email address')}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type='email'
                        placeholder='noreply@example.com'
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {cloudflare ? (
                <FormField
                  control={form.control}
                  name='account_id'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Account ID')}</FormLabel>
                      <FormControl>
                        <Input {...field} maxLength={32} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : (
                <>
                  <FormField
                    control={form.control}
                    name='host'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('SMTP Host')}</FormLabel>
                        <FormControl>
                          <Input {...field} placeholder='smtp.example.com' />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className='grid min-w-0 grid-cols-[1fr_1.5fr] items-start gap-2'>
                    <FormField
                      control={form.control}
                      name='port'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Port')}</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              type='number'
                              min={1}
                              max={65535}
                              value={
                                Number.isNaN(field.value) ? '' : field.value
                              }
                              onChange={(e) =>
                                field.onChange(e.target.valueAsNumber)
                              }
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name='security'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('SMTP encryption')}</FormLabel>
                          <Select
                            value={field.value}
                            onValueChange={field.onChange}
                            items={{
                              none: t('No encryption'),
                              ssl_tls: 'SSL/TLS',
                              starttls: 'STARTTLS',
                            }}
                          >
                            <FormControl>
                              <SelectTrigger className='w-full min-w-0'>
                                <SelectValue className='truncate' />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value='starttls'>STARTTLS</SelectItem>
                              <SelectItem value='ssl_tls'>SSL/TLS</SelectItem>
                              <SelectItem value='none'>
                                {t('No encryption')}
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name='username'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Username')}</FormLabel>
                        <FormControl>
                          <Input {...field} autoComplete='off' />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </>
              )}
              <FormField
                control={form.control}
                name='secret'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {cloudflare
                        ? t('Cloudflare API token')
                        : t('Password / Access Token')}
                    </FormLabel>
                    <FormControl>
                      <PasswordInput
                        {...field}
                        autoComplete='new-password'
                        placeholder={
                          existing?.has_secret
                            ? t('Leave blank to keep the existing credential')
                            : ''
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className='grid min-w-0 grid-cols-2 items-start gap-3 border-t pt-3 sm:col-span-2'>
                {fields.map(({ name, label, min, max }) => (
                  <FormField
                    key={name}
                    name={name}
                    control={form.control}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{label}</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            type='number'
                            min={min}
                            max={max}
                            value={Number.isNaN(field.value) ? '' : field.value}
                            onChange={(e) =>
                              field.onChange(e.target.valueAsNumber)
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ))}
              </div>
              <SettingsSwitchField
                controlId='email-relay-enabled'
                label={t('Enabled')}
                checked={enabled}
                className='py-1 sm:col-span-2'
                onCheckedChange={(value) => form.setValue('enabled', value)}
              />
            </fieldset>
            <DialogFooter>
              <Button
                type='button'
                variant='outline'
                onClick={props.onClose}
                disabled={props.saving}
              >
                {t('Cancel')}
              </Button>
              <Button type='submit' disabled={props.saving}>
                {props.saving ? t('Saving...') : t('Save')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
