/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { Table } from '@tanstack/react-table'
import { SlidersHorizontal } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { InboxSelect } from '@/components/console/inbox'
import { DataTableViewOptions } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

import { CompactDateTimeRangePicker } from '../../components/compact-date-time-range-picker'
import {
  LogsFilterField,
  LogsFilterInput,
  LogsFilterToolbar,
} from '../../components/logs-filter-toolbar'
import type { AuditFilters, AuditLog } from '../api'

function AuditFilterSelect(props: {
  compact?: boolean
  label: string
  value: string
  options: { value: string; label: string; disabled?: boolean }[]
  onChange: (value: string) => void
}) {
  if (props.compact) {
    return (
      <InboxSelect
        label={props.label}
        value={props.value}
        options={props.options}
        onChange={props.onChange}
        className='max-w-40 text-[13px] data-[size=default]:h-8 max-sm:max-w-full max-sm:flex-1'
      />
    )
  }
  return (
    <LogsFilterField>
      <Combobox
        options={props.options}
        value={props.value}
        onValueChange={(value) => {
          if (value !== null) props.onChange(value)
        }}
        aria-label={props.label}
        className='w-full'
      />
    </LogsFilterField>
  )
}

export function AuditLogFilterBar(props: {
  table: Table<AuditLog>
  navigation?: ReactNode
  filters: AuditFilters
  onChange: (patch: Partial<AuditFilters>) => void
  scope: 'all' | 'self'
  accessOnly?: boolean
  tokenScope: string
  defaultTokenScope: string
  currentTokenRef?: string
  onTokenScopeChange: (value: string) => void
  isFetching: boolean
  onSearch: () => void
  onReset: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Partial<AuditFilters>>({})
  const dateFilter = (
    <LogsFilterField
      wide
      className={props.navigation ? 'max-sm:flex-1' : undefined}
    >
      <CompactDateTimeRangePicker
        short={!!props.navigation}
        className={
          props.navigation
            ? 'h-8 w-auto max-w-full text-[13px] max-sm:w-full'
            : undefined
        }
        start={
          props.filters.start_timestamp === undefined
            ? undefined
            : new Date(props.filters.start_timestamp * 1000)
        }
        end={
          props.filters.end_timestamp === undefined
            ? undefined
            : new Date(props.filters.end_timestamp * 1000)
        }
        onChange={({ start, end }) =>
          props.onChange({
            start_timestamp: start
              ? Math.floor(start.getTime() / 1000)
              : undefined,
            end_timestamp: end ? Math.floor(end.getTime() / 1000) : undefined,
          })
        }
      />
    </LogsFilterField>
  )
  const mainFilters = (
    <>
      <AuditFilterSelect
        compact={!!props.navigation}
        label={t('Result')}
        value={props.filters.success ?? 'all'}
        options={[
          { value: 'all', label: t('All results') },
          { value: 'true', label: t('Success') },
          { value: 'false', label: t('Failed') },
        ]}
        onChange={(value) =>
          props.onChange({ success: value === 'all' ? undefined : value })
        }
      />
      {props.accessOnly ? (
        <AuditFilterSelect
          label={t('Token scope')}
          value={props.tokenScope}
          options={[
            { value: 'all', label: t('All tokens') },
            {
              value: 'current',
              label: t('Current token'),
              disabled: !props.currentTokenRef,
            },
            {
              value: 'historical',
              label: t('Historical tokens'),
              disabled: props.currentTokenRef === undefined,
            },
          ]}
          onChange={props.onTokenScopeChange}
        />
      ) : (
        <AuditFilterSelect
          compact={!!props.navigation}
          label={t('Category')}
          value={props.filters.category ?? 'all'}
          options={[
            { value: 'all', label: t('All categories') },
            { value: 'login', label: t('Login') },
            { value: 'security', label: t('Account security') },
            { value: 'operation', label: t('Operation audit') },
            { value: 'access_token', label: t('Access Token') },
          ]}
          onChange={(value) =>
            props.onChange({ category: value === 'all' ? undefined : value })
          }
        />
      )}
    </>
  )
  const advancedFilters =
    !props.accessOnly || props.scope === 'all' ? (
      <>
        {!props.accessOnly && (
          <>
            <LogsFilterField>
              <LogsFilterInput
                aria-label={t('Token identifier')}
                placeholder={t('Token identifier')}
                value={props.filters.token_ref ?? ''}
                onChange={(event) =>
                  props.onChange({ token_ref: event.target.value || undefined })
                }
              />
            </LogsFilterField>
            <LogsFilterField>
              <LogsFilterInput
                aria-label={t('Request ID')}
                placeholder={t('Request ID')}
                value={props.filters.request_id ?? ''}
                onChange={(event) =>
                  props.onChange({
                    request_id: event.target.value || undefined,
                  })
                }
              />
            </LogsFilterField>
          </>
        )}
        {props.scope === 'all' && (
          <LogsFilterField>
            <LogsFilterInput
              aria-label={t('Username')}
              placeholder={t('Username')}
              value={props.filters.username ?? ''}
              onChange={(event) =>
                props.onChange({ username: event.target.value || undefined })
              }
            />
          </LogsFilterField>
        )}
      </>
    ) : undefined
  const advancedCount = [
    props.filters.token_ref,
    props.filters.request_id,
    props.filters.username,
  ].filter(Boolean).length
  const filterCount =
    advancedCount +
    [
      props.filters.success,
      props.filters.category,
      props.tokenScope !== props.defaultTokenScope,
    ].filter(Boolean).length
  const hasFilters =
    filterCount > 0 ||
    props.filters.start_timestamp !== undefined ||
    props.filters.end_timestamp !== undefined
  if (props.navigation) {
    return (
      <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 sm:px-4'>
        {props.navigation}
        <div className='flex min-w-0 flex-wrap items-center gap-2 py-2 max-sm:w-full'>
          {dateFilter}
          <div className='flex min-w-0 items-center gap-2 max-sm:order-last max-sm:w-full'>
            {mainFilters}
          </div>
          <Dialog
            open={open}
            onOpenChange={(next) => {
              if (next) {
                setDraft({
                  token_ref: props.filters.token_ref,
                  username: props.filters.username,
                  request_id: props.filters.request_id,
                })
              }
              setOpen(next)
            }}
          >
            <DialogTrigger
              render={
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='h-8 shadow-none'
                />
              }
            >
              <SlidersHorizontal />
              {t('Filter')}
              {advancedCount > 0 && ` (${advancedCount})`}
            </DialogTrigger>
            <DialogContent className='sm:max-w-md'>
              <DialogHeader>
                <DialogTitle>{t('Filter')}</DialogTitle>
              </DialogHeader>
              <form
                className='grid gap-4'
                onSubmit={(event) => {
                  event.preventDefault()
                  props.onChange(draft)
                  setOpen(false)
                }}
              >
                {(['request_id', 'token_ref', 'username'] as const).map(
                  (key) => {
                    if (key === 'username' && props.scope !== 'all') return null
                    const label = {
                      username: t('Username'),
                      token_ref: t('Token identifier'),
                      request_id: t('Request ID'),
                    }[key]
                    return (
                      <label key={key} className='grid min-w-0 gap-1.5 text-sm'>
                        {label}
                        <LogsFilterInput
                          aria-label={label}
                          value={draft[key] ?? ''}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              [key]: event.target.value || undefined,
                            })
                          }
                        />
                      </label>
                    )
                  }
                )}
                <DialogFooter className='m-0 flex-row justify-end p-0'>
                  <Button
                    type='button'
                    variant='outline'
                    onClick={() => {
                      props.onReset()
                      setOpen(false)
                    }}
                  >
                    {t('Reset')}
                  </Button>
                  <Button type='submit'>{t('Search')}</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
          {hasFilters && (
            <Button
              type='button'
              size='sm'
              variant='ghost'
              onClick={props.onReset}
            >
              {t('Reset')}
            </Button>
          )}
          <DataTableViewOptions table={props.table} />
        </div>
      </div>
    )
  }
  return (
    <LogsFilterToolbar
      table={props.table}
      primaryFilters={
        <>
          {dateFilter}
          {mainFilters}
        </>
      }
      advancedFilters={advancedFilters}
      mobilePinnedFilters={dateFilter}
      mobileFilters={
        <>
          {mainFilters}
          {advancedFilters}
        </>
      }
      mobileFilterCount={filterCount}
      advancedFilterCount={advancedCount}
      hasActiveFilters={hasFilters}
      hasAdvancedActiveFilters={advancedCount > 0}
      searchLoading={props.isFetching}
      onSearch={props.onSearch}
      onReset={props.onReset}
    />
  )
}
