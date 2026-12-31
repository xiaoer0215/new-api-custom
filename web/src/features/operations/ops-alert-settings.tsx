import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { toIntlLocale } from '@/i18n/languages'

import { useAccountMutation } from './account-api'
import {
  type AlertReport,
  type AlertSettings,
  alertSettingsSchema,
} from './lib/ops-alert'

export function OpsAlertSettings({
  report,
  emailAvailable,
  onClose,
}: {
  report: AlertReport
  emailAvailable: boolean
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const settings = report.settings
  const form = useForm<AlertSettings>({
    resolver: zodResolver(alertSettingsSchema),
    mode: 'onChange',
    defaultValues: settings,
  })
  const save = useAccountMutation('ops-alerts')
  const [mute, setMute] = useState(-1)
  const submit = form.handleSubmit((data) => {
    save.mutate(
      { path: 'account-ops/alerts', body: mute >= 0 ? { ...data, mute_minutes: mute } : data },
      { onSuccess: onClose }
    )
  })
  const options = [
    { field: 'enabled', label: t('Alert center') },
    {
      field: 'site_message',
      label: t('Send site messages to the saving administrator'),
    },
    { field: 'email', label: t('Email') },
  ] as const
  const thresholds = [
    { field: 'load_percent', label: t('Load warning (%)'), min: 1, max: 100 },
    {
      field: 'cache_percent',
      label: t('Minimum cache hit rate (%)'),
      min: 0,
      max: 100,
    },
    {
      field: 'delay_minutes',
      label: t('Minimum duration (minutes)'),
      min: 0,
      max: 1440,
    },
  ] as const
  return (
    <Dialog open onOpenChange={(next) => !next && !save.isPending && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader className='pr-6'>
          <DialogTitle>{t('Alert settings')}</DialogTitle>
          <DialogDescription>
            {t(
              'The alert center takes over balance notifications while enabled. The traffic overflow threshold stays at {{percent}}%.',
              { percent: report.overflow_percent }
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          id='ops-alert-settings'
          onSubmit={submit}
          className='min-w-0 space-y-4'
        >
          <div className='divide-y rounded-md border px-3'>
            {options.map(({ field, label }) => (
              <div
                key={field}
                className='flex items-center justify-between gap-3 py-2.5'
              >
                <Label htmlFor={`ops-${field}`}>{label}</Label>
                <Controller
                  name={field}
                  control={form.control}
                  render={({ field: control }) => (
                    <Switch
                      id={`ops-${field}`}
                      checked={control.value}
                      onCheckedChange={control.onChange}
                    />
                  )}
                />
              </div>
            ))}
          </div>
          {!emailAvailable && (
            <Link
              className='text-primary text-xs underline'
              to='/admin/account-ops/channels'
            >
              {t('Configure and enable the notification email first.')}
            </Link>
          )}
          <div className='grid min-w-0 gap-4 sm:grid-cols-2'>
            {thresholds.map(({ field, label, min, max }) => (
              <div key={field} className='grid min-w-0 content-end gap-2'>
                <Label htmlFor={`ops-${field}`}>{label}</Label>
                <Input
                  id={`ops-${field}`}
                  type='number'
                  min={min}
                  max={max}
                  required
                  {...form.register(field, { valueAsNumber: true })}
                  aria-invalid={Boolean(form.formState.errors[field])}
                />
              </div>
            ))}
            <div className='grid min-w-0 content-end gap-2'>
              <Label htmlFor='ops-silence'>{t('Silence notifications')}</Label>
              <NativeSelect
                id='ops-silence'
                className='w-full'
                value={mute}
                onChange={(event) => setMute(Number(event.target.value))}
              >
                <option value={-1}>{t('Unchanged')}</option>
                <option value={0}>{t('Off')}</option>
                {[15, 60, 240, 1440].map((n) => (
                  <option key={n} value={n}>
                    {n} {t('Minutes')}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className='text-muted-foreground space-y-1 text-xs'>
            <p>
              {t(
                'Cache alerts require 10 known requests in five minutes. Set 0 to disable.'
              )}
            </p>
            {settings.silent_until > report.server_time && (
              <p>
                {t('Muted until')} ·{' '}
                {new Date(settings.silent_until * 1000).toLocaleString(
                  toIntlLocale(i18n.language)
                )}
              </p>
            )}
          </div>
        </form>
        <DialogFooter>
          <Button variant='outline' onClick={onClose} disabled={save.isPending}>
            {t('Cancel')}
          </Button>
          <Button
            form='ops-alert-settings'
            type='submit'
            disabled={!form.formState.isValid || save.isPending}
          >
            {t('Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
