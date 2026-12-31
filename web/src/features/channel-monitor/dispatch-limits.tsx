import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState, type RefObject } from 'react'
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
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

import { ChannelGroups } from './channel-groups'
import {
  channelLimitSchema,
  sameChannelLimit,
  type DispatchChannel,
  type DispatchPolicy,
  type Limit,
  type ChannelLimit,
} from './dispatch-api'
import { NumberField, Toggle } from './dispatch-options'
import { DispatchPoolSummary } from './dispatch-pool-summary'

const unlimited: Limit = { concurrency: 0, rpm: 0, tpm: 0 }
const defaultChannel: ChannelLimit = {
  ...unlimited,
  pool: '',
  auto_pool: false,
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

export function ChannelLimitDialog(
  props: Props & {
    channel: DispatchChannel
    finalFocus: RefObject<HTMLButtonElement | null>
    onClose: () => void
  }
) {
  const { t } = useTranslation()
  const { channel, policy: p } = props
  const id = String(channel.id)
  const original = p.channels[id]
  const [draft, setDraft] = useState<ChannelLimit | undefined>(original)
  const value = draft ?? defaultChannel
  const pools = Object.keys(p.pools)
  const canApply =
    !props.disabled &&
    !sameChannelLimit(draft, original) &&
    channelLimitSchema.safeParse(value).success &&
    (!value.pool || Object.hasOwn(p.pools, value.pool))

  function update(patch: Partial<ChannelLimit>) {
    setDraft({ ...value, ...patch })
  }

  function apply() {
    if (!canApply) return
    const channels = { ...p.channels }
    const autoPools = { ...p.auto_pools }
    if (!draft) {
      delete channels[id]
    } else if (draft.pool !== (original?.pool ?? '')) {
      // Pool membership changes affect peer channels only after confirmation.
      for (const pool of [original?.pool, draft.pool]) {
        if (!pool || !Object.hasOwn(autoPools, pool) || !autoPools[pool]) {
          continue
        }
        for (const [channelId, member] of Object.entries(channels)) {
          if (member.pool === pool) {
            channels[channelId] = { ...member, auto_pool: false }
          }
        }
        delete autoPools[pool]
      }
      channels[id] = { ...draft, auto_pool: false }
    } else {
      channels[id] = draft
    }
    props.onChange({ ...p, channels, auto_pools: autoPools })
    props.onClose()
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <DialogContent
        initialFocus={(method) => method === 'keyboard'}
        finalFocus={props.finalFocus}
        className='flex min-w-0 flex-col gap-0 overflow-hidden rounded-md p-0 sm:max-w-xl'
      >
        <DialogHeader className='min-w-0 gap-1.5 border-b px-5 py-4 pe-12'>
          <DialogTitle className='leading-snug'>
            {t('Channel limits')}
          </DialogTitle>
          <DialogDescription className='flex min-w-0 items-center gap-2 text-sm'>
            <span className='truncate' title={channel.name}>
              {channel.name || t('Unknown')}
            </span>
            <span className='shrink-0 text-xs tabular-nums'>#{id}</span>
          </DialogDescription>
        </DialogHeader>
        <div className='@container flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-4'>
          {channel.group && <ChannelGroups group={channel.group} />}
          <fieldset className='min-w-0 space-y-3' disabled={props.disabled}>
            <CapacityFields value={value} onChange={update} />
            <div className='grid min-w-0 gap-3 @md:grid-cols-2'>
              <label className='flex min-w-0 flex-col gap-1.5 text-xs font-medium'>
                {t('Shared pool')}
                <NativeSelect
                  className='[&>select]:border-foreground/50 mt-auto w-full min-w-0 [&>select]:h-9 [&>select]:rounded-md'
                  aria-label={t('Shared pool')}
                  value={value.pool}
                  onChange={(e) => update({ pool: e.target.value })}
                >
                  <NativeSelectOption value=''>{t('None')}</NativeSelectOption>
                  {pools.map((name) => (
                    <NativeSelectOption key={name} value={name}>
                      {name}{' '}
                      {p.auto_pools[name]
                        ? `· ${t('Automatically grouped')}`
                        : ''}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <label className='flex min-w-0 flex-col gap-1.5 text-xs font-medium'>
                {t('Price protection basis')}
                <NativeSelect
                  className='[&>select]:border-foreground/50 mt-auto w-full min-w-0 [&>select]:h-9 [&>select]:rounded-md'
                  aria-label={t('Price protection basis')}
                  value={value.price_basis ?? 'rate'}
                  onChange={(e) => {
                    const selected = e.target.value
                    update({
                      price_basis:
                        selected === 'margin' || selected === 'sale'
                          ? selected
                          : undefined,
                    })
                  }}
                >
                  <NativeSelectOption value='rate'>
                    {t('Maximum upstream multiplier')}
                  </NativeSelectOption>
                  <NativeSelectOption value='sale'>
                    {t('Cost exceeds sale price')}
                  </NativeSelectOption>
                  <NativeSelectOption value='margin'>
                    {t('Margin after commission')}
                  </NativeSelectOption>
                </NativeSelect>
              </label>
              {value.price_basis === 'margin' && (
                <NumberField
                  label={t('Minimum margin after commission (%)')}
                  value={value.min_margin ?? 0}
                  max={100}
                  decimal
                  onChange={(min_margin) => update({ min_margin })}
                />
              )}
              {!value.price_basis && (
                <NumberField
                  label={t('Maximum upstream multiplier')}
                  value={value.max_rate}
                  max={1_000_000}
                  decimal
                  onChange={(max_rate) => update({ max_rate })}
                />
              )}
            </div>
            <p className='text-muted-foreground text-xs'>
              {value.price_basis
                ? t(
                    'Uses confirmed bills from the last 10 minutes. Missing data keeps the current hold. Turn off pausing for alerts only.'
                  )
                : t(
                    'Zero disables the corresponding limit. Price protection must also be enabled in dispatch rules.'
                  )}
            </p>
            <div className='grid gap-x-6 border-t @xl:grid-cols-2'>
              <Toggle
                disabled={
                  props.disabled || (!value.price_basis && !value.max_rate)
                }
                checked={value.price_block}
                label={
                  value.price_basis
                    ? t('Pause when the rule is triggered')
                    : t('Pause above threshold')
                }
                onChange={(price_block) => update({ price_block })}
              />
              <Toggle
                disabled={
                  props.disabled ||
                  !value.price_block ||
                  (!value.price_basis && !value.max_rate)
                }
                checked={value.auto_resume}
                label={t('Resume when the price recovers')}
                onChange={(auto_resume) => update({ auto_resume })}
              />
            </div>
          </fieldset>
        </div>
        <DialogFooter className='m-0 flex-row flex-wrap items-center justify-end rounded-none px-4 py-3'>
          <Button
            type='button'
            size='sm'
            variant='ghost'
            className='text-muted-foreground me-auto h-9 gap-1.5'
            onClick={() => setDraft(undefined)}
            disabled={props.disabled || !draft}
          >
            <RotateCcw aria-hidden />
            {t('Reset')}
          </Button>
          <Button
            type='button'
            variant='outline'
            className='h-9'
            onClick={props.onClose}
          >
            {t('Cancel')}
          </Button>
          <Button
            type='button'
            className='h-9'
            onClick={apply}
            disabled={!canApply}
          >
            {t('Apply changes')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PoolLimits(
  props: Props & { userId?: number; dirty?: boolean }
) {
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
  const isAutomatic = Boolean(p.auto_pools[current])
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
    const autoPools = { ...p.auto_pools }
    delete autoPools[current]
    props.onChange({ ...p, pools, auto_pools: autoPools })
    setSelected('')
  }
  function makeManual() {
    const channels = { ...p.channels }
    for (const [id, channel] of Object.entries(channels)) {
      if (channel.pool === current) {
        channels[id] = { ...channel, auto_pool: false }
      }
    }
    const autoPools = { ...p.auto_pools }
    delete autoPools[current]
    props.onChange({ ...p, channels, auto_pools: autoPools })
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
                  {pool}{' '}
                  {p.auto_pools[pool] ? `· ${t('Automatically grouped')}` : ''}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {isAutomatic && !props.disabled && (
              <Button variant='outline' type='button' onClick={makeManual}>
                {t('Make pool manual')}
              </Button>
            )}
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
          {isAutomatic && (
            <p className='text-muted-foreground text-xs'>
              {t(
                'Each automatic pool uses the smallest non-zero limit across current members. Zero means unset.'
              )}
            </p>
          )}
          <fieldset disabled={props.disabled || isAutomatic}>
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
          <Toggle
            disabled={props.disabled || isAutomatic}
            label={t('Members share one upstream wallet')}
            checked={isAutomatic || !!p.pools[current].shared_wallet}
            onChange={(shared_wallet) =>
              props.onChange({
                ...p,
                pools: {
                  ...p.pools,
                  [current]: { ...p.pools[current], shared_wallet },
                },
              })
            }
          />
          {props.dirty ? (
            <p className='text-muted-foreground text-xs'>
              {t('Save changes to refresh the pool summary.')}
            </p>
          ) : (
            members.length > 0 && (
              <DispatchPoolSummary name={current} userId={props.userId} />
            )
          )}
        </>
      )}
    </div>
  )
}
