/*
Copyright (C) 2023-2026 QuantumNous
*/
import type { Table } from '@tanstack/react-table'
import {
  Layers,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConsoleTabs } from '@/components/console/inbox'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { API_KEY_STATUS_OPTIONS } from '../constants'
import type { ApiKey } from '../types'
import { useApiKeys } from './api-keys-provider'

export function KeyListToolbar(props: {
  table: Table<ApiKey>
  refreshing: boolean
  onRefresh: () => void
  rows: ApiKey[]
  groupLabels: ReadonlyMap<string, string>
  group: string
  onGroup: (value: string) => void
  search: string
  onSearch: (value: string) => void
  status: string
  onStatus: (value: string) => void
  activeToken: boolean
  onToken: (value: string) => void
}) {
  const { t } = useTranslation()
  const [optionsOpen, setOptionsOpen] = useState(false)
  const { setOpen } = useApiKeys()
  const groups = [
    ...new Set(props.rows.map((k) => k.group || '').filter(Boolean)),
  ]
  if (props.group && !groups.includes(props.group)) groups.push(props.group)
  const views = [
    { value: '', label: t('All keys'), count: props.rows.length },
    ...API_KEY_STATUS_OPTIONS.filter(
      (v) =>
        Number(v.value) < 3 ||
        props.status === v.value ||
        props.rows.some((k) => String(k.status) === v.value)
    ).map((v) => ({
      value: v.value,
      label: t(v.label),
      count: props.rows.filter((k) => String(k.status) === v.value).length,
    })),
  ]
  return (
    <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 sm:px-4'>
      <ConsoleTabs
        className='max-w-full [&_[role=tablist]]:min-h-14'
        label={t('Status')}
        value={props.status}
        views={views}
        onChange={props.onStatus}
      />
      <div className='flex w-full max-w-full min-w-0 flex-wrap items-center justify-end gap-1.5 py-2 sm:w-auto sm:gap-2'>
        <label className='relative min-w-20 flex-1 max-sm:basis-full sm:w-56 sm:max-w-64'>
          <Search className='text-muted-foreground absolute start-2.5 top-1/2 size-4 -translate-y-1/2' />
          <Input
            type='search'
            aria-label={t('Search keys')}
            placeholder={t('Search name, key or group')}
            className='h-9 ps-8 text-[13px]'
            value={props.search}
            onChange={(e) => props.onSearch(e.target.value)}
          />
        </label>
        <Select
          value={props.group}
          onValueChange={(value) => props.onGroup(value ?? '')}
        >
          <SelectTrigger
            aria-label={t('Key group')}
            className='min-w-0 text-[13px] data-[size=default]:h-9 max-sm:flex-1 sm:max-w-44'
          >
            <Layers
              className='text-muted-foreground hidden size-4 sm:block'
              aria-hidden
            />
            <SelectValue className='min-w-0 truncate'>
              <span className='truncate'>
                {props.group
                  ? props.groupLabels.get(props.group) || props.group
                  : t('All groups')}
              </span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent
            align='end'
            alignItemWithTrigger={false}
            className='w-max max-w-[min(20rem,85vw)]'
          >
            <SelectItem value=''>{t('All groups')}</SelectItem>
            {groups.map((group) => (
              <SelectItem key={group} value={group}>
                {props.groupLabels.get(group) || group}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant='outline'
          size='icon-lg'
          aria-label={t('Refresh')}
          title={t('Refresh')}
          disabled={props.refreshing}
          onClick={props.onRefresh}
        >
          <RefreshCw
            className={
              props.refreshing ? 'motion-safe:animate-spin' : undefined
            }
          />
        </Button>
        <Popover open={optionsOpen} onOpenChange={setOptionsOpen}>
          <PopoverTrigger
            render={
              <Button
                variant='outline'
                size='icon-lg'
                aria-label={t('View')}
                title={t('Toggle columns')}
              />
            }
          >
            <SlidersHorizontal
              className={props.activeToken ? 'text-primary' : undefined}
            />
          </PopoverTrigger>
          <PopoverContent align='end' className='w-64 gap-3'>
            <form
              className='grid gap-2'
              onSubmit={(event) => {
                event.preventDefault()
                props.onToken(
                  String(new FormData(event.currentTarget).get('token') || '')
                )
                event.currentTarget.reset()
                setOptionsOpen(false)
              }}
            >
              <Input
                type='password'
                name='token'
                autoComplete='off'
                placeholder={t('Filter by API key...')}
                aria-label={t('Filter by API key...')}
              />
              <div className='flex gap-2'>
                {props.activeToken && (
                  <Button
                    type='button'
                    className='flex-1'
                    variant='outline'
                    onClick={() => {
                      props.onToken('')
                      setOptionsOpen(false)
                    }}
                  >
                    {t('Reset')}
                  </Button>
                )}
                <Button className='flex-1' type='submit' variant='secondary'>
                  <Search />
                  {t('Search')}
                </Button>
              </div>
            </form>
            <strong className='text-xs'>{t('Toggle columns')}</strong>
            {props.table
              .getAllColumns()
              .filter((c) => c.accessorFn && c.getCanHide())
              .map((c) => (
                <label key={c.id} className='flex items-center gap-2 text-sm'>
                  <input
                    type='checkbox'
                    checked={c.getIsVisible()}
                    onChange={c.getToggleVisibilityHandler()}
                  />
                  {String(c.columnDef.header)}
                </label>
              ))}
          </PopoverContent>
        </Popover>
        <Button
          size='lg'
          aria-label={t('New key')}
          className='gap-1 max-sm:px-2 max-sm:text-[13px]'
          onClick={() => setOpen('create')}
        >
          <Plus />
          <span className='@max-[318px]/keys:sr-only'>{t('New key')}</span>
        </Button>
      </div>
    </div>
  )
}
