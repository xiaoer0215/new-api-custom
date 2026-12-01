import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import type { ChannelModelInventory } from '../../api'
import { CHANNEL_TYPES } from '../../constants'

export function ModelBatchChannelPicker(props: {
  label: string
  channels: ChannelModelInventory['channels']
  selected: number[]
  excluded: number[]
  onChange: (ids: number[]) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [type, setType] = useState('all')
  const types = useMemo(
    () =>
      [...new Set(props.channels.map((channel) => channel.type))].sort(
        (a, b) => a - b
      ),
    [props.channels]
  )
  const needle = search.toLowerCase().trim()
  const filtered = props.channels.filter(
    (channel) =>
      (type === 'all' || String(channel.type) === type) &&
      [channel.name, channel.group, String(channel.id)].some((value) =>
        value.toLowerCase().includes(needle)
      )
  )
  return (
    <fieldset
      disabled={props.disabled}
      className='min-w-0 space-y-2 rounded-lg border p-3'
    >
      <legend className='px-1 text-sm font-medium'>
        {props.label} ({props.selected.length})
      </legend>
      <div className='flex flex-wrap gap-2'>
        <Input
          aria-label={`${props.label} ${t('Search')}`}
          placeholder={t('Search channels or groups')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className='min-w-0 flex-1'
          disabled={props.disabled}
        />
        <Select
          value={type}
          onValueChange={(value) => setType(String(value))}
          disabled={props.disabled}
        >
          <SelectTrigger
            className='w-36'
            aria-label={`${props.label} ${t('Channel Type')}`}
          >
            <SelectValue>
              {type === 'all'
                ? t('All types')
                : t(
                    CHANNEL_TYPES[Number(type) as keyof typeof CHANNEL_TYPES] ||
                      'Unknown'
                  )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value='all'>{t('All types')}</SelectItem>
              {types.map((value) => (
                <SelectItem key={value} value={String(value)}>
                  {t(
                    CHANNEL_TYPES[value as keyof typeof CHANNEL_TYPES] ||
                      'Unknown'
                  )}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <div className='flex gap-2'>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          disabled={props.disabled}
          onClick={() =>
            props.onChange([
              ...new Set([
                ...props.selected,
                ...filtered
                  .filter((channel) => !props.excluded.includes(channel.id))
                  .map((channel) => channel.id),
              ]),
            ])
          }
        >
          {t('Select filtered channels')}
        </Button>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          disabled={props.disabled}
          onClick={() => props.onChange([])}
        >
          {t('Clear selection')}
        </Button>
      </div>
      <ul
        className='max-h-48 space-y-2 overflow-y-auto overscroll-contain'
        aria-label={props.label}
      >
        {filtered.map((channel) => (
          <li key={channel.id} className='flex items-start gap-2 text-xs'>
            <Checkbox
              aria-label={`${props.label}: #${channel.id} ${channel.name}`}
              checked={props.selected.includes(channel.id)}
              disabled={props.disabled || props.excluded.includes(channel.id)}
              onCheckedChange={(checked) =>
                props.onChange(
                  checked
                    ? [...new Set([...props.selected, channel.id])]
                    : props.selected.filter((id) => id !== channel.id)
                )
              }
            />
            <span className='min-w-0 break-words'>
              #{channel.id} {channel.name}{' '}
              <span className='text-muted-foreground'>
                · {channel.group || t('Unassigned')}
              </span>{' '}
              {channel.status !== 1 && (
                <Badge variant='outline'>{t('Disabled')}</Badge>
              )}
            </span>
          </li>
        ))}
        {!filtered.length && (
          <li className='text-muted-foreground py-4 text-center'>
            {t('No matching records')}
          </li>
        )}
      </ul>
    </fieldset>
  )
}
