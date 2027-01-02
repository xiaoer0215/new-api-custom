import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { MultiSelect } from '@/components/multi-select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

import type { DispatchGroupTuning, DispatchPolicy } from './dispatch-api'
import type { ChannelMonitorSettings } from './types'

export function NumberField(props: {
  label: string
  value: number
  onChange: (value: number) => void
  max: number
  min?: number
  decimal?: boolean
}) {
  const min = props.min ?? 0
  const invalid =
    !Number.isFinite(props.value) ||
    (!props.decimal && !Number.isInteger(props.value)) ||
    props.value < min ||
    props.value > props.max
  return (
    <label className='flex min-w-0 flex-col gap-1.5 text-xs font-medium'>
      <span>{props.label}</span>
      <Input
        className='border-foreground/50 mt-auto h-9 rounded-md'
        type='number'
        required
        aria-label={props.label}
        aria-invalid={invalid}
        min={min}
        max={props.max}
        step={props.decimal ? 'any' : 1}
        value={Number.isNaN(props.value) ? '' : props.value}
        onChange={(e) => props.onChange(e.target.valueAsNumber)}
      />
      {invalid && (
        <span className='text-destructive'>
          {min} – {props.max}
        </span>
      )}
    </label>
  )
}

export function Toggle(props: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  const labelId = useId()
  return (
    <div className='flex min-h-11 min-w-0 items-center justify-between gap-4 py-2 pr-1 text-sm'>
      <span id={labelId} className='break-words'>
        {props.label}
      </span>
      <Switch
        aria-labelledby={labelId}
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={props.onChange}
      />
    </div>
  )
}

const preset: DispatchGroupTuning = {
  latency_multiple: 3,
  min_success: 0,
  price_tolerance: 1,
  weights: {
    success: 25,
    quality: 5,
    capacity: 15,
    first_byte: 15,
    throughput: 10,
    completion: 10,
    cache: 5,
    queue: 5,
    cost: 5,
    balance: 5,
  },
}

function GroupScoring({
  value,
  disabled,
  onChange,
}: {
  value?: DispatchGroupTuning
  disabled: boolean
  onChange: (value?: DispatchGroupTuning) => void
}) {
  const { t } = useTranslation()
  const total = value && Object.values(value.weights).reduce((a, b) => a + b, 0)
  const labels = {
    success: t('Success rate'),
    quality: t('Quality score'),
    capacity: t('Spare capacity'),
    first_byte: t('First token'),
    throughput: t('Throughput'),
    completion: t('Stream completion'),
    cache: t('Cache hit rate'),
    queue: t('Queue length'),
    cost: t('Upstream cost'),
    balance: t('Balance'),
  }
  return (
    <div className='border-t pt-1'>
      <Toggle
        label={t('Customize group scoring')}
        checked={!!value}
        disabled={disabled}
        onChange={(on) => onChange(on ? preset : undefined)}
      />
      {value && (
        <fieldset className='min-w-0 space-y-3 pb-1' disabled={disabled}>
          <div className='grid gap-3 @xl:grid-cols-3'>
            {(
              [
                ['latency_multiple', t('Latency limit (× fastest)'), 1],
                ['min_success', t('Target success rate (%)'), 0],
                ['price_tolerance', t('Price tolerance (%)'), 0],
              ] as const
            ).map(([key, label, min]) => (
              <NumberField
                key={key}
                label={label}
                min={min}
                max={100}
                decimal
                value={value[key]}
                onChange={(next) => onChange({ ...value, [key]: next })}
              />
            ))}
          </div>
          <p className='text-muted-foreground text-xs'>
            {t(
              'If no channel meets the target, use health scores. Missing cost and balance are neutral.'
            )}
          </p>
          <p className='text-muted-foreground text-xs'>
            {t(
              'Recent automatic quality results contribute to this weight and value-for-money routing. Missing or expired results are neutral.'
            )}
          </p>
          <div className='flex flex-wrap items-center justify-between gap-2 text-xs font-medium'>
            <span>{t('Score weights (%)')}</span>
            <span
              className={
                total === 100 ? 'text-muted-foreground' : 'text-destructive'
              }
              role={total === 100 ? 'status' : 'alert'}
            >
              {Number.isFinite(total) ? total : '—'} / 100
            </span>
          </div>
          <div className='grid grid-cols-2 gap-3 @xl:grid-cols-3 @4xl:grid-cols-5'>
            {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
              <NumberField
                key={key}
                label={labels[key]}
                max={100}
                value={value.weights[key]}
                onChange={(next) =>
                  onChange({
                    ...value,
                    weights: { ...value.weights, [key]: next },
                  })
                }
              />
            ))}
          </div>
        </fieldset>
      )}
    </div>
  )
}

export function DispatchOptions(props: {
  value: DispatchPolicy
  groups: string[]
  onChange: (value: DispatchPolicy) => void
  disabled: boolean
  openMonitor: () => void
}) {
  const { t } = useTranslation()
  const p = props.value
  const selectable = new Set(props.groups)
  const visible = p.groups.filter((name) => selectable.has(name))
  const preserved = p.groups.filter((name) => !selectable.has(name))
  const [selectedGroup, setSelectedGroup] = useState(props.groups[0] ?? '')
  const activeGroup = props.groups.includes(selectedGroup)
    ? selectedGroup
    : (props.groups[0] ?? '')
  const currentStrategy = activeGroup
    ? (p.group_strategies?.[activeGroup] ?? 'value')
    : 'value'
  const flags = [
    ['priority_enabled', t('Priority and fallback rules')],
    ['capacity_enabled', t('Channel limits')],
    ['load_enabled', t('Capacity-based routing')],
    ['sticky_key_enabled', t('Reuse the upstream key per session')],
    ['pool_enabled', t('Shared pools')],
    ['auto_pool_enabled', t('Automatically group shared upstream quotas')],
    ['queue_enabled', t('Queue existing sessions')],
    ['recovery_enabled', t('Gradual recovery')],
    ['price_enabled', t('Upstream price protection')],
    ['rejections_enabled', t('Gateway rejections')],
    ['trace_enabled', t('Dispatch traces')],
  ] as const
  const fields = [
    ['overflow_percent', t('Divert new sessions at (%)'), 1, 100],
    ['queue_size', t('Queue capacity'), 0, 1000],
    ['wait_ms', t('Maximum wait (ms)'), 0, 30000],
    ['recovery_success', t('Successes per recovery step'), 1, 1000],
    ['cooldown_seconds', t('Cooldown (seconds)'), 1, 86400],
  ] as const
  return (
    <div className='space-y-5'>
      <div className='grid gap-3 @3xl:grid-cols-[minmax(0,1fr)_auto] @3xl:items-end'>
        <div className='min-w-0 space-y-2'>
          <Label htmlFor='dispatch-groups'>{t('Apply to groups')}</Label>
          <MultiSelect
            id='dispatch-groups'
            disabled={props.disabled || !props.groups.length}
            allowCreate={false}
            placeholder={preserved.length ? t('Select group') : t('All groups')}
            selected={visible}
            maxVisibleChips={5}
            options={props.groups.map((value) => ({ label: value, value }))}
            onChange={(groups) =>
              props.onChange({ ...p, groups: [...preserved, ...groups] })
            }
            className='border-foreground/50 min-h-9 rounded-md'
          />
          <p className='text-muted-foreground text-xs'>
            {preserved.length
              ? t('{{count}} unavailable groups will be preserved.', {
                  count: preserved.length,
                })
              : t('Leave empty to apply to all groups.')}
          </p>
        </div>
        <button
          type='button'
          className='text-primary w-fit text-sm underline-offset-4 hover:underline'
          onClick={props.openMonitor}
        >
          {t('Priority strategy')} · {t('Flow role dispatch')}
        </button>
      </div>
      <section className='space-y-3 rounded-md border p-4'>
        <div className='flex flex-wrap items-start justify-between gap-3'>
          <div className='min-w-0'>
            <h3 className='text-sm font-semibold'>
              {t('Group routing preference')}
            </h3>
            <p className='text-muted-foreground mt-1 text-xs'>
              {t(
                'Choose how new sessions are distributed within each group. Unhealthy channels remain excluded.'
              )}
            </p>
          </div>
          <div className='w-full min-w-48 sm:w-56'>
            <Label htmlFor='dispatch-strategy-group'>{t('Select group')}</Label>
            <Select
              value={activeGroup}
              onValueChange={(value) => setSelectedGroup(String(value ?? ''))}
              disabled={props.disabled || props.groups.length === 0}
            >
              <SelectTrigger
                id='dispatch-strategy-group'
                className='border-foreground/50 mt-1 w-full'
              >
                <SelectValue placeholder={t('Select group')} />
              </SelectTrigger>
              <SelectContent>
                {props.groups.map((group) => (
                  <SelectItem key={group} value={group}>
                    {group}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {activeGroup ? (
          <div className='grid gap-2 md:grid-cols-3'>
            {(
              [
                [
                  'cost',
                  t('Cost-first'),
                  t('Favor lower upstream multipliers after health checks.'),
                ],
                [
                  'stability',
                  t('Stability-first'),
                  t('Favor recent success rate and faster response.'),
                ],
                [
                  'value',
                  t('Value for money'),
                  t('Balance price, quality, response time, success rate, and load.'),
                ],
              ] as const
            ).map(([strategy, title, description]) => (
              <button
                key={strategy}
                type='button'
                aria-pressed={currentStrategy === strategy}
                disabled={props.disabled}
                className='focus-visible:ring-ring/50 hover:bg-muted/60 aria-pressed:border-primary aria-pressed:bg-primary/5 min-h-20 rounded-md border p-3 text-left transition-colors outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60'
                onClick={() =>
                  props.onChange({
                    ...p,
                    group_strategies: {
                      ...p.group_strategies,
                      [activeGroup]: strategy,
                    },
                  })
                }
              >
                <span className='block text-sm font-medium'>{title}</span>
                <span className='text-muted-foreground mt-1 block text-xs leading-relaxed'>
                  {description}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className='text-muted-foreground rounded-md border border-dashed px-3 py-4 text-sm'>
            {t('No groups are available to configure.')}
          </p>
        )}
        {activeGroup && (
          <GroupScoring
            key={activeGroup}
            disabled={props.disabled}
            value={
              p.group_tuning && Object.hasOwn(p.group_tuning, activeGroup)
                ? p.group_tuning[activeGroup]
                : undefined
            }
            onChange={(value) => {
              const group_tuning = { ...p.group_tuning }
              if (value) group_tuning[activeGroup] = value
              else delete group_tuning[activeGroup]
              props.onChange({ ...p, group_tuning })
            }}
          />
        )}
      </section>
      <div className='grid gap-x-8 @2xl:grid-cols-2 @5xl:grid-cols-3'>
        {flags.map(([key, label]) => (
          <div className='border-b' key={key}>
            <Toggle
              label={label}
              checked={p[key]}
              disabled={props.disabled}
              onChange={(v) => props.onChange({ ...p, [key]: v })}
            />
          </div>
        ))}
      </div>
      <p className='text-muted-foreground -mt-3 text-xs'>
        {t(
          'Automatic grouping requires the same provider type, normalized upstream URL, and single API key. Manual pool assignments stay unchanged.'
        )}
      </p>
      <div className='grid grid-cols-2 gap-4 @2xl:grid-cols-3 @5xl:grid-cols-5'>
        {fields.map(([key, label, min, max]) => (
          <NumberField
            key={key}
            label={label}
            min={min}
            max={max}
            value={p[key]}
            onChange={(value) => props.onChange({ ...p, [key]: value })}
          />
        ))}
      </div>
    </div>
  )
}

type FlowConfigProps = {
  value: ChannelMonitorSettings
  onChange: (settings: ChannelMonitorSettings) => void
  channels: { channel_id: number; channel_name: string }[]
}
export function FlowConfig(props: FlowConfigProps) {
  const { t } = useTranslation()
  const v = props.value
  const options = props.channels.map((c) => ({
    label: `#${c.channel_id} ${c.channel_name}`,
    value: String(c.channel_id),
  }))
  const primary = (v.main_flow_channel_ids ?? []).map(String)
  const secondary = (v.secondary_flow_channel_ids ?? []).map(String)
  return (
    <section className='space-y-3 rounded-md border p-4'>
      <Toggle
        label={t('Main flow enabled')}
        checked={v.main_flow_enabled}
        onChange={(main_flow_enabled) =>
          props.onChange({ ...v, main_flow_enabled })
        }
      />
      <div className='grid min-w-0 gap-4 @2xl:grid-cols-2'>
        <div className='min-w-0 space-y-2'>
          <Label htmlFor='primary-channels'>
            {t('Select primary channels')}
          </Label>
          <MultiSelect
            id='primary-channels'
            allowCreate={false}
            searchLabels
            options={options.filter((o) => !secondary.includes(o.value))}
            selected={primary}
            maxVisibleChips={5}
            placeholder={t('Select primary channels')}
            onChange={(values) =>
              props.onChange({
                ...v,
                main_flow_channel_ids: values.map(Number),
              })
            }
          />
        </div>
        <div className='min-w-0 space-y-2'>
          <Label htmlFor='secondary-channels'>
            {t('Select secondary channels')}
          </Label>
          <MultiSelect
            id='secondary-channels'
            allowCreate={false}
            searchLabels
            options={options.filter((o) => !primary.includes(o.value))}
            selected={secondary}
            maxVisibleChips={5}
            placeholder={t('Select secondary channels')}
            onChange={(values) =>
              props.onChange({
                ...v,
                secondary_flow_channel_ids: values.map(Number),
              })
            }
          />
        </div>
      </div>
      <div className='grid gap-4 @2xl:grid-cols-3'>
        <NumberField
          label={`${t('Main flow healthy share')} (%)`}
          max={85}
          value={v.main_flow_healthy_share}
          onChange={(main_flow_healthy_share) =>
            props.onChange({ ...v, main_flow_healthy_share })
          }
        />
        <NumberField
          label={`${t('Main flow degraded share')} (%)`}
          max={100}
          value={v.main_flow_degraded_share}
          onChange={(main_flow_degraded_share) =>
            props.onChange({ ...v, main_flow_degraded_share })
          }
        />
        <NumberField
          label={`${t('Main flow critical share')} (%)`}
          max={1}
          value={v.main_flow_critical_share}
          onChange={(main_flow_critical_share) =>
            props.onChange({ ...v, main_flow_critical_share })
          }
        />
      </div>
    </section>
  )
}
