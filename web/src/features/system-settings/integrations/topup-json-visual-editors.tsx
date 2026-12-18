/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.
*/
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { safeJsonParseWithValidation } from '../utils/json-parser'
import { isObjectRecord } from '../utils/json-validators'

type JsonObject = Record<string, unknown>

type VisualEditorProps = {
  value: string
  onChange: (value: string) => void
}

type GroupSelectProps = {
  options: string[]
  value: string
  onChange: (value: string) => void
}

type NumericInputProps = {
  value: number | undefined
  onChange: (value: number | undefined) => void
  step?: string
  min?: number
  ariaLabel: string
}

function NumericInput({
  value,
  onChange,
  step = '0.01',
  min,
  ariaLabel,
}: NumericInputProps) {
  return (
    <Input
      type='number'
      step={step}
      min={min}
      value={value ?? ''}
      aria-label={ariaLabel}
      onChange={(event) => {
        const nextValue = event.target.value
        onChange(nextValue === '' ? undefined : Number(nextValue))
      }}
      className='w-24 max-w-24 min-w-0'
    />
  )
}

function parseObject(value: string): JsonObject {
  return safeJsonParseWithValidation<JsonObject>(value, {
    fallback: {},
    validator: isObjectRecord,
    silent: true,
  })
}

function stringifyObject(value: JsonObject) {
  return JSON.stringify(value, null, 2)
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

function ActionButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <Button
      tone='danger'
      type='button'
      variant='ghost'
      size='icon-sm'
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onClick()
      }}
    >
      <Trash2 className='h-4 w-4' />
    </Button>
  )
}

function EmptyState({ children }: { children: string }) {
  return (
    <div className='text-muted-foreground rounded-md border border-dashed p-5 text-center text-sm'>
      {children}
    </div>
  )
}

function GroupSelect({ options, value, onChange }: GroupSelectProps) {
  const { t } = useTranslation()
  const availableOptions =
    value && !options.includes(value) ? [value, ...options] : options

  return (
    <Select
      value={value || null}
      onValueChange={(nextValue) => {
        if (typeof nextValue === 'string' && nextValue !== '')
          onChange(nextValue)
      }}
    >
      <SelectTrigger className='min-w-44'>
        <SelectValue placeholder={t('Select a group')} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {availableOptions.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

export function AmountGiftVisualEditor({ value, onChange }: VisualEditorProps) {
  const { t } = useTranslation()
  const [newAmount, setNewAmount] = useState('')
  const [newGift, setNewGift] = useState('')
  const parsed = useMemo(() => parseObject(value), [value])
  const entries = useMemo(
    () =>
      Object.entries(parsed)
        .map(([amount, gift]) => ({
          amount: Number(amount),
          gift: toNumber(gift),
        }))
        .filter(
          (entry): entry is { amount: number; gift: number } =>
            Number.isFinite(entry.amount) &&
            entry.amount > 0 &&
            entry.gift !== undefined
        )
        .sort((a, b) => a.amount - b.amount),
    [parsed]
  )

  const updateGift = (amount: number, gift: number | undefined) => {
    const next = parseObject(value)
    if (gift === undefined) delete next[String(amount)]
    else next[String(amount)] = gift
    onChange(stringifyObject(next))
  }

  const addGift = () => {
    const amount = Number(newAmount)
    const gift = Number(newGift)
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !Number.isFinite(gift) ||
      gift < 0
    ) {
      return
    }
    const next = parseObject(value)
    next[String(amount)] = gift
    onChange(stringifyObject(next))
    setNewAmount('')
    setNewGift('')
  }

  return (
    <div className='space-y-4'>
      {entries.length === 0 ? (
        <EmptyState>
          {t('No amount options configured. Add amounts below to get started.')}
        </EmptyState>
      ) : (
        <div className='overflow-x-auto rounded-md border'>
          <table className='w-full min-w-[34rem] text-sm'>
            <thead className='bg-muted/50 text-muted-foreground'>
              <tr>
                <th className='px-3 py-2 text-left font-medium'>
                  {t('Recharge Amount')}
                </th>
                <th className='px-3 py-2 text-left font-medium'>{t('Gift')}</th>
                <th className='w-12 px-3 py-2' />
              </tr>
            </thead>
            <tbody className='divide-y'>
              {entries.map((entry) => (
                <tr key={entry.amount}>
                  <td className='px-3 py-2 font-mono'>${entry.amount}</td>
                  <td className='px-3 py-2'>
                    <NumericInput
                      value={entry.gift}
                      min={0}
                      step='1'
                      ariaLabel={`${t('Gift')} ${entry.amount}`}
                      onChange={(gift) => updateGift(entry.amount, gift)}
                    />
                  </td>
                  <td className='px-3 py-2 text-right'>
                    <ActionButton
                      label={t('Delete')}
                      onClick={() => updateGift(entry.amount, undefined)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className='grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end'>
        <div>
          <label
            className='text-muted-foreground mb-1 block text-xs'
            htmlFor='new-gift-amount'
          >
            {t('Recharge Amount')}
          </label>
          <Input
            id='new-gift-amount'
            type='number'
            min='0.01'
            step='0.01'
            value={newAmount}
            onChange={(event) => setNewAmount(event.target.value)}
          />
        </div>
        <div>
          <label
            className='text-muted-foreground mb-1 block text-xs'
            htmlFor='new-gift-value'
          >
            {t('Gift')}
          </label>
          <Input
            id='new-gift-value'
            type='number'
            min='0'
            step='1'
            value={newGift}
            onChange={(event) => setNewGift(event.target.value)}
          />
        </div>
        <Button
          type='button'
          onClick={addGift}
          disabled={!newAmount || !newGift}
        >
          <Plus className='mr-2 h-4 w-4' />
          {t('Add')}
        </Button>
      </div>
    </div>
  )
}

type GroupNumberMapVisualEditorProps = VisualEditorProps & {
  groupOptions: string[]
  valueLabel: string
  step: string
  min: number
}

function GroupNumberMapVisualEditor({
  value,
  onChange,
  groupOptions,
  valueLabel,
  step,
  min,
}: GroupNumberMapVisualEditorProps) {
  const { t } = useTranslation()
  const [newGroup, setNewGroup] = useState('')
  const [newValue, setNewValue] = useState('')
  const parsed = useMemo(() => parseObject(value), [value])
  const entries = useMemo(
    () =>
      Object.entries(parsed)
        .map(([group, amount]) => ({ group, amount: toNumber(amount) }))
        .filter(
          (entry): entry is { group: string; amount: number } =>
            entry.group.trim() !== '' && entry.amount !== undefined
        )
        .sort((a, b) => a.group.localeCompare(b.group)),
    [parsed]
  )

  const updateGroup = (group: string, amount: number | undefined) => {
    const next = parseObject(value)
    if (amount === undefined) delete next[group]
    else next[group] = amount
    onChange(stringifyObject(next))
  }

  const addGroup = () => {
    const group = newGroup.trim()
    const amount = Number(newValue)
    if (!group || !Number.isFinite(amount) || amount < min) return
    const next = parseObject(value)
    next[group] = amount
    onChange(stringifyObject(next))
    setNewGroup('')
    setNewValue('')
  }

  return (
    <div className='space-y-4'>
      {entries.length === 0 ? (
        <EmptyState>
          {t('No groups yet. Add a group to get started.')}
        </EmptyState>
      ) : (
        <div className='overflow-x-auto rounded-md border'>
          <table className='w-full min-w-[34rem] text-sm'>
            <thead className='bg-muted/50 text-muted-foreground'>
              <tr>
                <th className='px-3 py-2 text-left font-medium'>
                  {t('Group')}
                </th>
                <th className='px-3 py-2 text-left font-medium'>
                  {valueLabel}
                </th>
                <th className='w-12 px-3 py-2' />
              </tr>
            </thead>
            <tbody className='divide-y'>
              {entries.map((entry) => (
                <tr key={entry.group}>
                  <td className='px-3 py-2 font-medium'>{entry.group}</td>
                  <td className='px-3 py-2'>
                    <NumericInput
                      value={entry.amount}
                      min={min}
                      step={step}
                      ariaLabel={`${valueLabel} ${entry.group}`}
                      onChange={(amount) => updateGroup(entry.group, amount)}
                    />
                  </td>
                  <td className='px-3 py-2 text-right'>
                    <ActionButton
                      label={t('Remove {{group}}', { group: entry.group })}
                      onClick={() => updateGroup(entry.group, undefined)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className='grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end'>
        <div>
          <label
            className='text-muted-foreground mb-1 block text-xs'
            htmlFor={`new-${valueLabel}`}
          >
            {t('Group')}
          </label>
          <GroupSelect
            options={groupOptions}
            value={newGroup}
            onChange={setNewGroup}
          />
        </div>
        <div>
          <label
            className='text-muted-foreground mb-1 block text-xs'
            htmlFor={`new-value-${valueLabel}`}
          >
            {valueLabel}
          </label>
          <Input
            id={`new-value-${valueLabel}`}
            type='number'
            min={min}
            step={step}
            value={newValue}
            onChange={(event) => setNewValue(event.target.value)}
          />
        </div>
        <Button
          type='button'
          onClick={addGroup}
          disabled={!newGroup.trim() || !newValue}
        >
          <Plus className='mr-2 h-4 w-4' />
          {t('Add group')}
        </Button>
      </div>
    </div>
  )
}

export function GroupMinTopupVisualEditor(
  props: VisualEditorProps & { groupOptions: string[] }
) {
  const { t } = useTranslation()
  return (
    <GroupNumberMapVisualEditor
      {...props}
      groupOptions={props.groupOptions}
      valueLabel={t('Minimum top-up')}
      step='0.01'
      min={0}
    />
  )
}

export function TopupGroupCreditRatioVisualEditor(
  props: VisualEditorProps & { groupOptions: string[] }
) {
  const { t } = useTranslation()
  return (
    <GroupNumberMapVisualEditor
      {...props}
      groupOptions={props.groupOptions}
      valueLabel={t('Group Ratio')}
      step='0.01'
      min={0}
    />
  )
}

type GroupAmountOverride = JsonObject

type OverrideRow = {
  group: string
  baseAmount: number
  override: GroupAmountOverride
}

export function GroupAmountOverridesVisualEditor({
  value,
  onChange,
  groupOptions,
}: VisualEditorProps & { groupOptions: string[] }) {
  const { t } = useTranslation()
  const [newGroup, setNewGroup] = useState('')
  const [newBaseAmount, setNewBaseAmount] = useState('')
  const [newAmount, setNewAmount] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [newGift, setNewGift] = useState('')
  const parsed = useMemo(() => parseObject(value), [value])
  const rows = useMemo(
    () =>
      Object.entries(parsed).flatMap<OverrideRow>(([group, groupValue]) => {
        if (!isObjectRecord(groupValue)) return []
        return Object.entries(groupValue)
          .map(([baseAmount, override]) => {
            const amount = Number(baseAmount)
            if (
              !Number.isFinite(amount) ||
              amount <= 0 ||
              !isObjectRecord(override)
            ) {
              return null
            }
            return { group, baseAmount: amount, override }
          })
          .filter((row): row is OverrideRow => row !== null)
      }),
    [parsed]
  )

  const updateOverride = (
    group: string,
    baseAmount: number,
    key: 'amount' | 'discounted_price' | 'gift',
    fieldValue: number | undefined
  ) => {
    const next = parseObject(value)
    const groupValue = isObjectRecord(next[group]) ? { ...next[group] } : {}
    const existingOverride = groupValue[String(baseAmount)]
    const current = isObjectRecord(existingOverride)
      ? { ...existingOverride }
      : {}
    if (fieldValue === undefined) delete current[key]
    else current[key] = fieldValue
    groupValue[String(baseAmount)] = current
    next[group] = groupValue
    onChange(stringifyObject(next))
  }

  const deleteOverride = (group: string, baseAmount: number) => {
    const next = parseObject(value)
    const groupValue = isObjectRecord(next[group]) ? { ...next[group] } : {}
    delete groupValue[String(baseAmount)]
    if (Object.keys(groupValue).length === 0) delete next[group]
    else next[group] = groupValue
    onChange(stringifyObject(next))
  }

  const addOverride = () => {
    const group = newGroup.trim()
    const baseAmount = Number(newBaseAmount)
    if (!group || !Number.isFinite(baseAmount) || baseAmount <= 0) return
    const next = parseObject(value)
    const groupValue = isObjectRecord(next[group]) ? { ...next[group] } : {}
    const override: GroupAmountOverride = {}
    const amount = Number(newAmount)
    const price = Number(newPrice)
    const gift = Number(newGift)
    if (newAmount && Number.isFinite(amount) && amount > 0) {
      override.amount = amount
    }
    if (newPrice && Number.isFinite(price) && price >= 0) {
      override.discounted_price = price
    }
    if (newGift && Number.isFinite(gift) && gift >= 0) {
      override.gift = gift
    }
    groupValue[String(baseAmount)] = override
    next[group] = groupValue
    onChange(stringifyObject(next))
    setNewGroup('')
    setNewBaseAmount('')
    setNewAmount('')
    setNewPrice('')
    setNewGift('')
  }

  return (
    <div className='space-y-4'>
      {rows.length === 0 ? (
        <EmptyState>
          {t('No groups yet. Add a group to get started.')}
        </EmptyState>
      ) : (
        <div className='overflow-x-auto rounded-md border'>
          <table className='w-[720px] min-w-[720px] table-fixed text-sm'>
            <colgroup>
              <col className='w-[104px]' />
              <col className='w-[136px]' />
              <col className='w-[136px]' />
              <col className='w-[168px]' />
              <col className='w-[120px]' />
              <col className='w-14' />
            </colgroup>
            <thead className='bg-muted/50 text-muted-foreground'>
              <tr>
                <th className='px-3 py-2 text-left font-medium'>
                  {t('Group')}
                </th>
                <th className='px-3 py-2 text-left font-medium'>
                  {t('Recharge Amount')}
                </th>
                <th className='px-3 py-2 text-left font-medium'>
                  {t('Credited Amount')}
                </th>
                <th className='px-3 py-2 text-left font-medium'>
                  {t('Actual Payment Amount')}
                </th>
                <th className='px-3 py-2 text-left font-medium'>{t('Gift')}</th>
                <th className='w-12 px-3 py-2' />
              </tr>
            </thead>
            <tbody className='divide-y'>
              {rows.map((row) => (
                <tr key={`${row.group}-${row.baseAmount}`}>
                  <td className='px-3 py-2 font-medium'>{row.group}</td>
                  <td className='px-3 py-2 font-mono'>${row.baseAmount}</td>
                  <td className='px-3 py-2'>
                    <NumericInput
                      value={toNumber(row.override.amount)}
                      min={0}
                      step='0.01'
                      ariaLabel={`${t('Credited Amount')} ${row.group} ${row.baseAmount}`}
                      onChange={(amount) =>
                        updateOverride(
                          row.group,
                          row.baseAmount,
                          'amount',
                          amount
                        )
                      }
                    />
                  </td>
                  <td className='px-3 py-2'>
                    <NumericInput
                      value={toNumber(row.override.discounted_price)}
                      min={0}
                      step='0.01'
                      ariaLabel={`${t('Actual Payment Amount')} ${row.group} ${row.baseAmount}`}
                      onChange={(price) =>
                        updateOverride(
                          row.group,
                          row.baseAmount,
                          'discounted_price',
                          price
                        )
                      }
                    />
                  </td>
                  <td className='px-3 py-2'>
                    <NumericInput
                      value={toNumber(row.override.gift)}
                      min={0}
                      step='1'
                      ariaLabel={`${t('Gift')} ${row.group} ${row.baseAmount}`}
                      onChange={(gift) =>
                        updateOverride(row.group, row.baseAmount, 'gift', gift)
                      }
                    />
                  </td>
                  <td className='px-3 py-2 text-right'>
                    <ActionButton
                      label={t('Delete')}
                      onClick={() => deleteOverride(row.group, row.baseAmount)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className='grid gap-2 rounded-md border p-3 sm:grid-cols-2 lg:max-w-[720px] lg:grid-cols-[176px_120px_120px_120px_150px] lg:items-end'>
        <div>
          <label
            className='text-muted-foreground mb-1 block text-xs'
            htmlFor='new-override-group'
          >
            {t('Group')}
          </label>
          <GroupSelect
            options={groupOptions}
            value={newGroup}
            onChange={setNewGroup}
          />
        </div>
        <div>
          <label
            className='text-muted-foreground mb-1 block text-xs'
            htmlFor='new-override-base'
          >
            {t('Recharge Amount')}
          </label>
          <Input
            id='new-override-base'
            type='number'
            min='0.01'
            step='0.01'
            value={newBaseAmount}
            onChange={(event) => setNewBaseAmount(event.target.value)}
          />
        </div>
        <div>
          <label
            className='text-muted-foreground mb-1 block text-xs'
            htmlFor='new-override-amount'
          >
            {t('Credited Amount')}
          </label>
          <Input
            id='new-override-amount'
            type='number'
            min='0'
            step='0.01'
            value={newAmount}
            onChange={(event) => setNewAmount(event.target.value)}
          />
        </div>
        <div>
          <label
            className='text-muted-foreground mb-1 block text-xs'
            htmlFor='new-override-price'
          >
            {t('Actual Payment Amount')}
          </label>
          <Input
            id='new-override-price'
            type='number'
            min='0'
            step='0.01'
            value={newPrice}
            onChange={(event) => setNewPrice(event.target.value)}
          />
        </div>
        <div>
          <label
            className='text-muted-foreground mb-1 block text-xs'
            htmlFor='new-override-gift'
          >
            {t('Gift')}
          </label>
          <div className='flex gap-2'>
            <Input
              id='new-override-gift'
              type='number'
              min='0'
              step='1'
              value={newGift}
              onChange={(event) => setNewGift(event.target.value)}
            />
            <Button
              type='button'
              onClick={addOverride}
              disabled={!newGroup.trim() || !newBaseAmount}
              aria-label={t('Add')}
              title={t('Add')}
            >
              <Plus className='h-4 w-4' />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
