import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

import type {
  DispatchPolicy,
  DispatchChannel,
  Limit,
  ChannelLimit,
} from './dispatch-api'
import { NumberField, Toggle } from './dispatch-options'

const unlimited: Limit = { concurrency: 0, rpm: 0, tpm: 0 }
const defaultChannel: ChannelLimit = {
  ...unlimited,
  pool: '',
  max_rate: 0,
  price_block: false,
  auto_resume: false,
}
type Props = {
  policy: DispatchPolicy
  onChange: (value: DispatchPolicy) => void
  disabled: boolean
}

function CapacityFields(props: {
  value: Limit
  onChange: (value: Partial<Limit>) => void
}) {
  const { t } = useTranslation()
  return (
    <div className='grid gap-3 @sm:grid-cols-3'>
      <NumberField
        label={t('Concurrent requests')}
        value={props.value.concurrency}
        max={1000000}
        onChange={(concurrency) => props.onChange({ concurrency })}
      />
      <NumberField
        label={t('RPM')}
        value={props.value.rpm}
        max={100000000}
        onChange={(rpm) => props.onChange({ rpm })}
      />
      <NumberField
        label={t('TPM')}
        value={props.value.tpm}
        max={2000000000}
        onChange={(tpm) => props.onChange({ tpm })}
      />
    </div>
  )
}

export function DispatchChannelLimits(
  props: Props & { channels: DispatchChannel[] }
) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState('')
  const p = props.policy
  const ids = new Set(props.channels.map((c) => String(c.id)))
  const missing = Object.keys(p.channels)
    .filter((id) => !ids.has(id))
    .map((id) => ({ id: Number(id), name: t('Unknown'), group: '' }))
  const options = [...props.channels, ...missing].filter((c) =>
    [c.id, c.name, c.group]
      .join(' ')
      .toLowerCase()
      .includes(filter.trim().toLowerCase())
  )
  const current = options.find((c) => String(c.id) === selected) ?? options[0]
  const id = current ? String(current.id) : ''
  const value = p.channels[id] ?? defaultChannel
  const pools = Object.keys(p.pools)
  function update(patch: Partial<ChannelLimit>) {
    props.onChange({
      ...p,
      channels: { ...p.channels, [id]: { ...value, ...patch } },
    })
  }
  function clear() {
    const channels = { ...p.channels }
    delete channels[id]
    props.onChange({ ...p, channels })
  }
  return (
    <div className='space-y-4'>
      <div className='grid min-w-0 gap-3 @2xl:grid-cols-[1fr_2fr]'>
        <Input
          aria-label={t('Channel name or ID')}
          placeholder={t('Channel name or ID')}
          className='border-foreground/50 h-9'
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <NativeSelect
          aria-label={t('Select channel')}
          className='[&>select]:border-foreground/50 w-full min-w-0 [&>select]:h-9 [&>select]:rounded-md'
          value={id}
          onChange={(e) => setSelected(e.target.value)}
        >
          {options.map((c) => (
            <NativeSelectOption value={c.id} key={c.id}>
              #{c.id} · {c.name}{' '}
              {p.channels[c.id] ? ` · ${t('Configured')}` : ''}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {!current ? (
        <p>{t('No matching items')}</p>
      ) : (
        <>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='min-w-0 break-all'>
              <b>
                #{id} · {current.name}
              </b>
              <p className='text-muted-foreground text-xs'>{current.group}</p>
            </div>
            {!props.disabled && (
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={clear}
                disabled={!p.channels[id]}
              >
                <RotateCcw />
                {t('Reset')}
              </Button>
            )}
          </div>
          <fieldset className='min-w-0 space-y-4' disabled={props.disabled}>
            <CapacityFields value={value} onChange={update} />
            <div className='grid gap-3 @xl:grid-cols-2'>
              <label className='flex min-w-0 flex-col gap-1.5 text-xs font-medium'>
                {t('Shared pool')}
                <NativeSelect
                  className='[&>select]:border-foreground/50 mt-auto w-full min-w-0 [&>select]:h-9 [&>select]:rounded-md'
                  value={value.pool}
                  onChange={(e) => update({ pool: e.target.value })}
                >
                  <NativeSelectOption value=''>{t('None')}</NativeSelectOption>
                  {pools.map((name) => (
                    <NativeSelectOption key={name} value={name}>
                      {name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <NumberField
                label={t('Maximum upstream multiplier')}
                value={value.max_rate}
                max={1_000_000}
                decimal
                onChange={(max_rate) => update({ max_rate })}
              />
            </div>
            <p className='text-muted-foreground text-xs'>
              {t(
                'Zero disables the corresponding limit. Price protection must also be enabled in dispatch rules.'
              )}
            </p>
            <div className='grid gap-x-6 border-t @xl:grid-cols-2'>
              <Toggle
                disabled={props.disabled || !value.max_rate}
                checked={value.price_block}
                label={t('Pause above threshold')}
                onChange={(price_block) => update({ price_block })}
              />
              <Toggle
                disabled={
                  props.disabled || !value.price_block || !value.max_rate
                }
                checked={value.auto_resume}
                label={t('Resume when the price recovers')}
                onChange={(auto_resume) => update({ auto_resume })}
              />
            </div>
          </fieldset>
        </>
      )}
    </div>
  )
}

export function PoolLimits(props: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [selected, setSelected] = useState('')
  const p = props.policy
  const poolNames = Object.keys(p.pools)
  const current = poolNames.includes(selected) ? selected : poolNames[0]
  const members = Object.entries(p.channels)
    .filter(([, c]) => c.pool === current)
    .map(([id]) => `#${id}`)
  const trimmed = name.trim()
  const conflict =
    trimmed !== '' &&
    (Object.hasOwn(p.pools, trimmed) ||
      Object.hasOwn(Object.prototype, trimmed) ||
      new TextEncoder().encode(trimmed).length > 128 ||
      /\p{Cc}/u.test(trimmed))
  function addPool() {
    if (!trimmed || conflict) return
    props.onChange({ ...p, pools: { ...p.pools, [trimmed]: unlimited } })
    setSelected(trimmed)
    setName('')
  }
  function remove() {
    if (members.length) return
    const pools = { ...p.pools }
    delete pools[current]
    props.onChange({ ...p, pools })
    setSelected('')
  }
  return (
    <div className='space-y-4'>
      <p className='text-muted-foreground text-xs'>
        {t(
          'Assign channels to the same pool only when they share an upstream quota. Zero means unlimited.'
        )}
      </p>
      {!props.disabled && (
        <div className='flex min-w-0 flex-wrap items-center gap-2'>
          <Input
            className='border-foreground/50 h-9 min-w-36 flex-1'
            placeholder={t('Pool name')}
            aria-label={t('Pool name')}
            aria-invalid={conflict}
            value={name}
            maxLength={128}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                addPool()
              }
            }}
          />
          <Button
            type='button'
            variant='outline'
            onClick={addPool}
            disabled={!trimmed || conflict}
          >
            <Plus />
            {t('Add')}
          </Button>
          {conflict && (
            <span role='alert' className='text-destructive w-full text-xs'>
              {t('Invalid or duplicate pool name')}
            </span>
          )}
        </div>
      )}
      {!current ? (
        <p className='text-muted-foreground text-sm'>{t('No data yet')}</p>
      ) : (
        <>
          <div className='flex flex-wrap items-center gap-2'>
            <NativeSelect
              aria-label={t('Shared pool')}
              value={current}
              onChange={(e) => setSelected(e.target.value)}
              className='[&>select]:border-foreground/50 min-w-36 flex-1 [&>select]:h-9 [&>select]:rounded-md'
            >
              {poolNames.map((pool) => (
                <NativeSelectOption key={pool} value={pool}>
                  {pool}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {!props.disabled && (
              <Button
                variant='outline'
                type='button'
                onClick={remove}
                disabled={members.length > 0}
              >
                <Trash2 />
                {t('Delete')}
              </Button>
            )}
          </div>
          <p className='text-muted-foreground text-xs break-words'>
            {t('Channels')} · {members.join(', ') || t('None')}
          </p>
          <fieldset disabled={props.disabled}>
            <CapacityFields
              value={p.pools[current]}
              onChange={(patch) =>
                props.onChange({
                  ...p,
                  pools: {
                    ...p.pools,
                    [current]: { ...p.pools[current], ...patch },
                  },
                })
              }
            />
          </fieldset>
        </>
      )}
    </div>
  )
}
