import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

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
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { handleServerError } from '@/lib/handle-server-error'

import {
  SettingsForm,
  SettingsControlGroup,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import type { CyberSettings } from './defaults'
import { useSavePolicy } from './use-save-policy'

const cyberSchema = z.object({
  cyber_session_block_enabled: z.boolean(),
  cyber_session_block_ttl_seconds: z.number().int().min(1).max(2592000),
  cyber_policy_user_allowlist: z
    .string()
    .max(16384)
    .refine(
      (raw) =>
        raw.trim() === '' ||
        raw
          .split(/[,\s]+/u)
          .filter(Boolean)
          .every(
            (value) =>
              /^\d+$/u.test(value) &&
              Number.isSafeInteger(Number(value)) &&
              Number(value) > 0
          )
    ),
})

export function CyberPolicySection(props: { defaultValues: CyberSettings }) {
  const { t } = useTranslation()
  const save = useSavePolicy()
  const form = useForm<CyberSettings>({
    resolver: zodResolver(cyberSchema),
    defaultValues: props.defaultValues,
  })
  useEffect(() => {
    form.reset(props.defaultValues)
  }, [props.defaultValues, form])

  const onSubmit = async (values: CyberSettings) => {
    const updates = Object.entries(values).filter(
      ([key, value]) =>
        value !== props.defaultValues[key as keyof CyberSettings]
    )
    try {
      if (updates.length > 0) {
        await save.mutateAsync(
          Object.fromEntries(
            updates.map(([key, value]) => [key, String(value)])
          )
        )
      }
    } catch (error) {
      handleServerError(error)
    }
  }

  return (
    <SettingsSection title={t('Cyber session blocking')}>
      <h3 className='text-sm font-medium'>{t('Cyber session blocking')}</h3>
      <p className='text-muted-foreground text-sm'>
        {t(
          'When upstream returns cyber_policy, record a zero-charge event and block the same session before forwarding subsequent requests. Session IDs and conversation history are hashed per user and API token.'
        )}
      </p>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={form.formState.isSubmitting}
            saveLabel='Save cyber policy'
          />
          <SettingsControlGroup>
            <FormField
              control={form.control}
              name='cyber_session_block_enabled'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Enable cyber session blocking')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Blocked sessions receive HTTP 403. Disabling this switch keeps upstream cyber events visible in logs.'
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
          </SettingsControlGroup>
          <FormField
            control={form.control}
            name='cyber_session_block_ttl_seconds'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Cyber block duration (seconds)')}</FormLabel>
                <FormControl>
                  <Input
                    type='number'
                    min={1}
                    max={2592000}
                    {...field}
                    onChange={(event) =>
                      field.onChange(
                        event.target.value === ''
                          ? Number.NaN
                          : Number(event.target.value)
                      )
                    }
                  />
                </FormControl>
                <FormDescription>
                  {t(
                    'Default: 3600 seconds. Allowed range: 1 to 2592000 seconds.'
                  )}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='cyber_policy_user_allowlist'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Cyber user allowlist')}</FormLabel>
                <FormControl>
                  <Textarea rows={3} {...field} />
                </FormControl>
                <FormDescription>
                  {t(
                    'Positive user IDs separated by commas or whitespace. Allowlisted users only generate logs and skip local session blocking; upstream rejection still applies.'
                  )}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <p className='text-muted-foreground text-sm'>
            {t(
              'Redis shares blocks across instances. Without Redis, blocks are held in bounded local memory and cleared on restart.'
            )}
          </p>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
