import { CircleHelp } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

import { MonitorSettingsSection } from './monitor-settings-section'
import type { ChannelMonitorSettings } from './types'

type ProtectionSettings = Pick<
  ChannelMonitorSettings,
  | 'priority_strategy'
  | 'dynamic_priority_enabled'
  | 'dynamic_priority_window_minutes'
  | 'dynamic_priority_min_samples'
  | 'dynamic_priority_min_errors'
  | 'slow_threshold_seconds'
  | 'failure_threshold'
  | 'high_balance_usd'
  | 'balance_insufficient_block_enabled'
  | 'balance_insufficient_keywords'
  | 'balance_403_failure_threshold'
  | 'balance_403_failure_window_seconds'
  | 'balance_403_fast_probe_limit'
  | 'rate_limit_429_temporary_block_enabled'
>

function FieldHint({ label, text }: { label: string; text: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type='button'
        aria-label={`${label} · ${t('Details')}`}
        openOnHover
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) setOpen(true)
        }}
        onBlur={() => setOpen(false)}
        className='text-muted-foreground hover:text-foreground focus-visible:ring-ring -my-1 inline-flex size-6 shrink-0 items-center justify-center rounded-sm outline-none focus-visible:ring-2'
      >
        <CircleHelp className='size-3.5' aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        initialFocus={false}
        finalFocus={false}
        side='top'
        className='max-w-[calc(100vw-2rem)] gap-1.5 rounded-md p-3 text-xs'
      >
        <PopoverTitle>{label}</PopoverTitle>
        <PopoverDescription className='leading-5'>{text}</PopoverDescription>
      </PopoverContent>
    </Popover>
  )
}

function SettingSwitch(props: {
  label: string
  checked: boolean
  onChange: (enabled: boolean) => void
  hint?: string
}) {
  const id = useId()
  return (
    <div className='flex min-h-9 min-w-0 items-center gap-1 pe-3'>
      <Label
        htmlFor={id}
        className='min-w-0 text-sm leading-5 [overflow-wrap:anywhere]'
      >
        {props.label}
      </Label>
      {props.hint && <FieldHint label={props.label} text={props.hint} />}
      <Switch
        id={id}
        className='ms-auto'
        checked={props.checked}
        onCheckedChange={props.onChange}
      />
    </div>
  )
}

function Threshold(props: {
  label: string
  value: number
  min?: number
  max?: number
  emptyValue?: number
  onChange: (value: number) => void
  hint?: string
}) {
  const id = useId()
  return (
    <div className='flex min-w-0 flex-col gap-1.5'>
      <div className='flex min-w-0 items-center'>
        <Label
          className='min-w-0 text-xs leading-5 [overflow-wrap:anywhere]'
          htmlFor={id}
        >
          {props.label}
        </Label>
        {props.hint && <FieldHint label={props.label} text={props.hint} />}
      </div>
      <Input
        id={id}
        className='border-foreground/55 mt-auto h-9 rounded-md tabular-nums'
        type='number'
        min={props.min ?? 1}
        max={props.max}
        value={props.value}
        onChange={(event) =>
          props.onChange(Number(event.target.value || props.emptyValue || 0))
        }
      />
    </div>
  )
}

export function MonitorProtectionSettings(props: {
  value: ProtectionSettings
  onChange: (patch: Partial<ProtectionSettings>) => void
  onKeywordsChange: (text: string) => void
}) {
  const { value, onChange } = props
  const { t } = useTranslation()
  const strategyId = useId()
  const keywordsId = useId()
  return (
    <div className='grid min-w-0 gap-4 @5xl:grid-cols-2'>
      <MonitorSettingsSection
        title={t('Routing and health')}
        description={t(
          'Set how channel health is measured and how quickly priority reacts to recent requests.'
        )}
      >
        <div className='@container/routing min-w-0 space-y-3'>
          <SettingSwitch
            label={t('Enable dynamic priority')}
            checked={value.dynamic_priority_enabled}
            onChange={(dynamic_priority_enabled) =>
              onChange({ dynamic_priority_enabled })
            }
          />
          <div className='grid min-w-0 gap-x-4 gap-y-3 border-t pt-3 @xs/routing:grid-cols-2'>
            <div className='flex min-w-0 flex-col gap-1.5'>
              <Label htmlFor={strategyId} className='text-xs leading-5'>
                {t('Priority strategy')}
              </Label>
              <NativeSelect
                id={strategyId}
                className='[&>select]:border-foreground/55 mt-auto w-full min-w-0 [&>select]:h-9 [&>select]:rounded-md'
                value={value.priority_strategy || 'stability'}
                onChange={(event) =>
                  onChange({ priority_strategy: event.target.value })
                }
              >
                <NativeSelectOption value='stability'>
                  {t('Stability priority')}
                </NativeSelectOption>
                <NativeSelectOption value='manual'>
                  {t('Manual priority')}
                </NativeSelectOption>
              </NativeSelect>
            </div>
            <Threshold
              label={t('Window minutes')}
              value={value.dynamic_priority_window_minutes}
              onChange={(dynamic_priority_window_minutes) =>
                onChange({ dynamic_priority_window_minutes })
              }
            />
            <Threshold
              label={t('Priority min samples')}
              emptyValue={1}
              value={value.dynamic_priority_min_samples}
              onChange={(dynamic_priority_min_samples) =>
                onChange({ dynamic_priority_min_samples })
              }
            />
            <Threshold
              label={t('Priority min errors')}
              emptyValue={1}
              value={value.dynamic_priority_min_errors}
              onChange={(dynamic_priority_min_errors) =>
                onChange({ dynamic_priority_min_errors })
              }
            />
            <Threshold
              label={t('Slow threshold seconds')}
              value={value.slow_threshold_seconds}
              onChange={(slow_threshold_seconds) =>
                onChange({ slow_threshold_seconds })
              }
            />
            <Threshold
              label={t('Failure threshold')}
              value={value.failure_threshold}
              onChange={(failure_threshold) => onChange({ failure_threshold })}
            />
            <div className='col-span-full'>
              <Threshold
                label={t('High balance USD')}
                min={0}
                value={value.high_balance_usd}
                onChange={(high_balance_usd) => onChange({ high_balance_usd })}
              />
            </div>
          </div>
        </div>
      </MonitorSettingsSection>

      <MonitorSettingsSection
        title={t('Balance protection')}
        description={t(
          'Recognize insufficient balance responses, pause affected channels, and probe them for recovery.'
        )}
      >
        <div className='@container/protection min-w-0 space-y-3'>
          <SettingSwitch
            label={t('Balance insufficient block')}
            checked={value.balance_insufficient_block_enabled}
            onChange={(balance_insufficient_block_enabled) =>
              onChange({ balance_insufficient_block_enabled })
            }
          />
          <div className='grid min-w-0 gap-3 border-t pt-3 @md/protection:grid-cols-3'>
            <Threshold
              label={t('Balance 403 failure threshold')}
              max={1000}
              emptyValue={1}
              value={value.balance_403_failure_threshold}
              onChange={(balance_403_failure_threshold) =>
                onChange({ balance_403_failure_threshold })
              }
            />
            <Threshold
              label={t('Balance 403 failure window (seconds)')}
              max={86400}
              emptyValue={1}
              value={value.balance_403_failure_window_seconds}
              onChange={(balance_403_failure_window_seconds) =>
                onChange({ balance_403_failure_window_seconds })
              }
            />
            <Threshold
              label={t('Fast recovery probe attempts')}
              hint={t(
                'Sub2API and New API balances are checked after one minute and then every minute. A positive balance restores traffic. Other channels are tested immediately and every 5 seconds. Repeated failures extend the interval to 10 minutes.'
              )}
              max={1000}
              emptyValue={1}
              value={value.balance_403_fast_probe_limit}
              onChange={(balance_403_fast_probe_limit) =>
                onChange({ balance_403_fast_probe_limit })
              }
            />
          </div>
          <div className='min-w-0 space-y-1.5'>
            <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
              <Label htmlFor={keywordsId} className='text-xs leading-5'>
                {t('Balance insufficient keywords')}
              </Label>
              <span
                id={`${keywordsId}-hint`}
                className='text-muted-foreground ms-auto text-xs'
              >
                {t('Enter one keyword per line')}
              </span>
            </div>
            <Textarea
              id={keywordsId}
              aria-describedby={`${keywordsId}-hint`}
              className='border-foreground/55 h-32 min-h-24 resize-y rounded-md text-sm leading-5 whitespace-pre-wrap'
              value={(value.balance_insufficient_keywords || []).join('\n')}
              onChange={(event) => props.onKeywordsChange(event.target.value)}
            />
          </div>
          <div className='border-t pt-3'>
            <SettingSwitch
              label={t('Enable temporary blocking after HTTP 429')}
              hint={t(
                'The channel will be tested every 30 seconds and restored after a non-429 result'
              )}
              checked={value.rate_limit_429_temporary_block_enabled}
              onChange={(rate_limit_429_temporary_block_enabled) =>
                onChange({ rate_limit_429_temporary_block_enabled })
              }
            />
          </div>
        </div>
      </MonitorSettingsSection>
    </div>
  )
}
