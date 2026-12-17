/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useState } from 'react'
import { useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { DateTimePicker } from '@/components/datetime-picker'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { getCurrencyDisplay, getCurrencyLabel } from '@/lib/currency'
import dayjs from '@/lib/dayjs'
import { cn } from '@/lib/utils'

import type { ApiKeyFormValues } from '../lib'

export function KeyLimitsFields(props: { isUpdate: boolean }) {
  const { t } = useTranslation()
  const form = useFormContext<ApiKeyFormValues>()
  const unlimited = form.watch('unlimited_quota')
  const { meta } = getCurrencyDisplay()
  const currency = getCurrencyLabel()
  const [preset, setPreset] = useState(
    form.getValues('expired_time') ? 'custom' : 'forever'
  )
  const choices = [
    { value: 'forever', label: t('No expiry') },
    { value: 'hour', label: t('1 Hour') },
    { value: 'week', label: t('7 days') },
    { value: 'month', label: t('1 Month') },
    { value: 'custom', label: t('Custom') },
  ]

  return (
    <>
      <div
        className={cn(
          'grid items-start gap-3',
          !props.isUpdate && 'grid-cols-[minmax(0,1.36fr)_minmax(0,1fr)]'
        )}
      >
        <FormField
          control={form.control}
          name='remain_quota_dollars'
          render={({ field }) => (
            <FormItem className='min-w-0'>
              <div className='flex min-h-5 flex-wrap items-center justify-between gap-x-1 gap-y-1'>
                <FormLabel>
                  {t('Remaining key quota')} ({currency})
                </FormLabel>
                <FormField
                  control={form.control}
                  name='unlimited_quota'
                  render={({ field: toggle }) => (
                    <FormItem className='flex items-center gap-1.5'>
                      <FormControl>
                        <Checkbox
                          checked={toggle.value}
                          onCheckedChange={toggle.onChange}
                        />
                      </FormControl>
                      <FormLabel className='text-muted-foreground cursor-pointer text-xs font-normal'>
                        {t('Unlimited quota')}
                      </FormLabel>
                    </FormItem>
                  )}
                />
              </div>
              <FormControl>
                <Input
                  {...field}
                  className='h-9 min-w-0'
                  type='number'
                  step={meta.kind === 'tokens' ? 1 : 'any'}
                  min={0}
                  value={unlimited ? '' : (field.value ?? '')}
                  disabled={unlimited}
                  placeholder={
                    unlimited
                      ? t('Unrestricted')
                      : t('Enter quota in {{currency}}', { currency })
                  }
                  onChange={(e) =>
                    field.onChange(
                      e.target.value === '' ? undefined : e.target.valueAsNumber
                    )
                  }
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {!props.isUpdate && (
          <FormField
            control={form.control}
            name='tokenCount'
            render={({ field }) => (
              <FormItem className='min-w-0'>
                <FormLabel className='min-h-5'>{t('Quantity')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    className='h-9'
                    min='1'
                    step={1}
                    type='number'
                    placeholder={t('Number of keys to create')}
                    title={t(
                      'Create multiple API keys at once (random suffix will be added to names)'
                    )}
                    onChange={(e) =>
                      field.onChange(Number.parseInt(e.target.value, 10) || 1)
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
      </div>
      <FormField
        control={form.control}
        name='expired_time'
        render={({ field }) => (
          <FormItem className='min-w-0'>
            <FormLabel>{t('Expires at')}</FormLabel>
            <FormControl>
              <div
                role='group'
                aria-label={t('Expires at')}
                className='grid min-w-0 grid-cols-5 gap-1.5'
              >
                {choices.map((choice) => (
                  <Button
                    key={choice.value}
                    type='button'
                    variant='outline'
                    aria-pressed={preset === choice.value}
                    className={cn(
                      'h-auto min-h-9 rounded-md px-1 py-1.5 text-xs whitespace-normal shadow-none sm:text-[13px]',
                      preset === choice.value &&
                        'border-primary/50 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary'
                    )}
                    onClick={() => {
                      setPreset(choice.value)
                      if (choice.value === 'forever') field.onChange(null)
                      if (choice.value === 'hour') {
                        field.onChange(dayjs().add(1, 'hour').toDate())
                      }
                      if (choice.value === 'week') {
                        field.onChange(dayjs().add(7, 'day').toDate())
                      }
                      if (choice.value === 'month') {
                        field.onChange(dayjs().add(1, 'month').toDate())
                      }
                      if (choice.value === 'custom' && !field.value) {
                        field.onChange(dayjs().add(1, 'day').toDate())
                      }
                    }}
                  >
                    {choice.label}
                  </Button>
                ))}
              </div>
            </FormControl>
            {preset === 'custom' && (
              <DateTimePicker
                value={field.value ?? undefined}
                onChange={(date) => {
                  field.onChange(date ?? null)
                  if (!date) setPreset('forever')
                }}
                placeholder={t('Expires at')}
                className='min-w-0 [&_input[type=time]]:w-28'
              />
            )}
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  )
}
