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
import { ArrowUpDown, Check, Filter } from 'lucide-react'
import { Fragment, useCallback, useState, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTableViewModeToggle } from '@/components/data-table'
import {
  sideDrawerContentClassName,
  sideDrawerFormClassName,
  sideDrawerHeaderClassName,
} from '@/components/drawer-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { getGroupDisplayName } from '@/lib/group-display'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import {
  FILTER_ALL,
  getSortLabels,
  MODEL_ORDER_SORTS,
  type SortOption,
  type ViewMode,
} from '../constants'
import type { PricingModel, PricingVendor, TokenUnit } from '../types'
import { PricingSidebar } from './pricing-sidebar'
import { SearchBar } from './search-bar'

export interface PricingToolbarProps {
  searchValue?: string
  onSearchChange?: (value: string) => void
  onSearchClear?: () => void
  filteredCount: number
  totalCount?: number
  showAvailableModels?: boolean
  onAvailabilityChange?: (value: boolean) => void
  sortBy: string
  onSortChange: (value: string) => void
  tokenUnit: TokenUnit
  onTokenUnitChange: (value: TokenUnit) => void
  showRechargePrice: boolean
  onRechargePriceChange: (value: boolean) => void
  viewMode: ViewMode
  onViewModeChange: (value: ViewMode) => void
  quotaTypeFilter: string
  endpointTypeFilter: string
  vendorFilter: string
  groupFilter: string
  tagFilter: string
  onQuotaTypeChange: (value: string) => void
  onEndpointTypeChange: (value: string) => void
  onVendorChange: (value: string) => void
  onGroupChange: (value: string) => void
  onTagChange: (value: string) => void
  vendors: PricingVendor[]
  groups: string[]
  groupRatios?: Record<string, number>
  groupDisplayNames?: Record<string, { en?: string; zh_tw?: string }>
  tags: string[]
  models: PricingModel[]
  hasActiveFilters: boolean
  activeFilterCount: number
  onClearFilters: () => void
}

type SegmentOption = {
  value: string
  label: string
  tooltip?: string
  icon?: ComponentType<{ className?: string }>
}

function SegmentedControl(props: {
  options: SegmentOption[]
  value: string
  onChange: (value: string) => void
  ariaLabel: string
}) {
  return (
    <div
      role='group'
      aria-label={props.ariaLabel}
      className='bg-muted inline-flex h-8 items-center rounded-lg border p-0.5'
    >
      {props.options.map((option) => {
        const Icon = option.icon
        const isActive = option.value === props.value
        const button = (
          <button
            key={option.value}
            type='button'
            onClick={() => props.onChange(option.value)}
            aria-pressed={isActive}
            className={cn(
              'inline-flex h-full items-center justify-center rounded-md text-xs font-medium transition-all',
              Icon && !option.label ? 'w-7' : 'gap-1.5 px-3',
              isActive
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {Icon && <Icon className='size-3.5' />}
            {option.label}
          </button>
        )

        if (!option.tooltip) {
          return button
        }

        return (
          <Tooltip key={option.value}>
            <TooltipTrigger render={button} />
            <TooltipContent side='bottom' className='text-xs'>
              {option.tooltip}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}

export function PricingToolbar(props: PricingToolbarProps) {
  const { t, i18n } = useTranslation()
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [groupPickerOpen, setGroupPickerOpen] = useState(false)
  const sortLabels = getSortLabels(t)
  const sortEntries = Object.entries(sortLabels)
  const sortGroups = [
    {
      id: 'order',
      entries: sortEntries.filter(([value]) => MODEL_ORDER_SORTS.has(value)),
    },
    {
      id: 'other',
      entries: sortEntries.filter(([value]) => !MODEL_ORDER_SORTS.has(value)),
    },
  ]

  const handleAvailabilityChange = useCallback(
    (value: string) => props.onAvailabilityChange?.(value === 'available'),
    [props]
  )
  const selectedGroupName =
    props.groupFilter === FILTER_ALL
      ? t('All Groups')
      : getGroupDisplayName(
          props.groupFilter,
          props.groupDisplayNames?.[props.groupFilter],
          i18n.language
        )
  const selectedGroupRatio =
    props.groupFilter === FILTER_ALL
      ? undefined
      : (props.groupRatios?.[props.groupFilter] ?? 1)
  const selectedVendor = props.vendors.find(
    (vendor) => vendor.name === props.vendorFilter
  )

  return (
    <div className='bg-card min-w-0 rounded-md border p-3 sm:p-3.5'>
      <div className='flex min-w-0 flex-col gap-3'>
        <div className='flex min-w-0 flex-col gap-2 sm:flex-row'>
          <Popover open={groupPickerOpen} onOpenChange={setGroupPickerOpen}>
            <PopoverTrigger
              render={
                <Button
                  type='button'
                  variant='outline'
                  aria-label={t('Group')}
                  aria-expanded={groupPickerOpen}
                  className='border-border bg-card h-9 w-full shrink-0 justify-start gap-2 rounded-md px-3 text-xs sm:w-[230px]'
                />
              }
            >
              <span className='text-muted-foreground shrink-0'>
                {t('Group')}:
              </span>
              <span className='min-w-0 flex-1 truncate text-left font-medium'>
                {selectedGroupName}
              </span>
              {selectedGroupRatio !== undefined && (
                <span className='text-success shrink-0 rounded-sm border border-(--status-good)/20 bg-(--status-good)/10 px-1.5 py-0.5 text-[11px] font-medium'>
                  ×{selectedGroupRatio.toFixed(2)}
                </span>
              )}
            </PopoverTrigger>
            <PopoverContent
              align='start'
              className='w-[min(20rem,calc(100vw-2rem))] p-1'
            >
              <Command>
                <CommandInput placeholder={t('Search groups...')} />
                <CommandList>
                  <CommandEmpty>{t('No results found.')}</CommandEmpty>
                  {[FILTER_ALL, ...props.groups].map((group) => {
                    const label =
                      group === FILTER_ALL
                        ? t('All Groups')
                        : getGroupDisplayName(
                            group,
                            props.groupDisplayNames?.[group],
                            i18n.language
                          )
                    const ratio = props.groupRatios?.[group] ?? 1
                    return (
                      <CommandItem
                        key={group}
                        value={`${label} ${group}`}
                        onSelect={() => {
                          props.onGroupChange(group)
                          setGroupPickerOpen(false)
                        }}
                        className='gap-2'
                      >
                        <span className='min-w-0 flex-1 truncate'>{label}</span>
                        {group !== FILTER_ALL && (
                          <span className='text-muted-foreground font-mono text-[11px]'>
                            ×{ratio.toFixed(2)}
                          </span>
                        )}
                        {props.groupFilter === group && (
                          <Check className='size-3.5' />
                        )}
                      </CommandItem>
                    )
                  })}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          {props.searchValue !== undefined &&
            props.onSearchChange &&
            props.onSearchClear && (
              <SearchBar
                value={props.searchValue}
                onChange={props.onSearchChange}
                onClear={props.onSearchClear}
                placeholder={t(
                  'Search model name, provider, endpoint, or tag...'
                )}
                className='min-w-0 flex-1'
              />
            )}
        </div>

        <div className='flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between'>
          <div className='flex min-w-0 items-center gap-2'>
            <Select
              value={props.vendorFilter}
              onValueChange={(value) => value && props.onVendorChange(value)}
            >
              <SelectTrigger
                aria-label={t('All Vendors')}
                className='h-9 min-w-0 flex-1 rounded-md border-slate-200 bg-white text-xs lg:hidden'
              >
                <SelectValue>
                  {selectedVendor?.icon
                    ? getLobeIcon(selectedVendor.icon, 16)
                    : null}
                  <span className='min-w-0 truncate'>
                    {props.vendorFilter === FILTER_ALL
                      ? t('All Vendors')
                      : props.vendorFilter}
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent align='start' className='max-h-72 min-w-[220px]'>
                <SelectItem value={FILTER_ALL}>{t('All Vendors')}</SelectItem>
                {props.vendors.map((vendor) => (
                  <SelectItem key={vendor.id} value={vendor.name}>
                    {vendor.icon ? getLobeIcon(vendor.icon, 16) : null}
                    <span className='min-w-0 flex-1 truncate'>
                      {vendor.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => setMobileFiltersOpen(true)}
              className='h-9 shrink-0 gap-1.5 lg:hidden'
            >
              <Filter className='size-4' />
              {t('Filter')}
              {props.activeFilterCount > 0 && (
                <Badge className='ml-0.5 size-5 justify-center p-0 text-[10px]'>
                  {props.activeFilterCount}
                </Badge>
              )}
            </Button>
          </div>
          <div className='flex min-w-0 flex-wrap items-center gap-2'>
            <div className='text-muted-foreground flex items-baseline gap-1 text-sm'>
              <span className='text-foreground font-semibold tabular-nums'>
                {props.filteredCount.toLocaleString()}
              </span>
              <span>
                {props.filteredCount === 1 ? t('model') : t('models')}
              </span>
              {props.totalCount != null &&
                props.filteredCount !== props.totalCount && (
                  <span className='text-muted-foreground/60 text-xs'>
                    / {props.totalCount.toLocaleString()}
                  </span>
                )}
            </div>
            <SegmentedControl
              options={[
                { value: 'available', label: t('Available') },
                { value: 'unavailable', label: t('Unavailable') },
              ]}
              value={props.showAvailableModels ? 'available' : 'unavailable'}
              onChange={handleAvailabilityChange}
              ariaLabel={t('Available Models')}
            />
          </div>

          <div className='flex min-w-0 flex-wrap items-center gap-2'>
            <ToggleGroup
              value={[props.showRechargePrice ? 'recharge' : 'standard']}
              onValueChange={(values) => {
                if (values.length > 0) {
                  props.onRechargePriceChange(values[0] === 'recharge')
                }
              }}
              variant='outline'
              size='sm'
              aria-label={t('Price display mode')}
            >
              <ToggleGroupItem value='standard'>
                {t('Standard')}
              </ToggleGroupItem>
              <ToggleGroupItem value='recharge'>
                {t('Recharge')}
              </ToggleGroupItem>
            </ToggleGroup>
            <ToggleGroup
              value={[props.tokenUnit]}
              onValueChange={(values) => {
                if (values[0] === 'M' || values[0] === 'K') {
                  props.onTokenUnitChange(values[0])
                }
              }}
              variant='outline'
              size='sm'
              aria-label={t('Token unit')}
            >
              <ToggleGroupItem value='M'>/1M</ToggleGroupItem>
              <ToggleGroupItem value='K'>/1K</ToggleGroupItem>
            </ToggleGroup>

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger
                render={
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    className='h-8 gap-1.5 px-3 text-xs'
                  />
                }
              >
                <ArrowUpDown className='size-3.5' />
                <span>
                  {sortLabels[props.sortBy as SortOption] || t('Sort')}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='w-44'>
                {sortGroups.map((group, index) => (
                  <Fragment key={group.id}>
                    {index > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuGroup>
                      {group.entries.map(([value, label]) => (
                        <DropdownMenuItem
                          key={value}
                          onClick={() => props.onSortChange(value)}
                          className='gap-2'
                        >
                          <Check
                            className={cn(
                              'size-4 shrink-0',
                              props.sortBy === value
                                ? 'opacity-100'
                                : 'opacity-0'
                            )}
                          />
                          {label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  </Fragment>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DataTableViewModeToggle
              value={props.viewMode}
              onChange={props.onViewModeChange}
            />
          </div>
        </div>
      </div>

      <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <SheetContent
          side='left'
          className={sideDrawerContentClassName('sm:max-w-md')}
        >
          <SheetHeader className={sideDrawerHeaderClassName()}>
            <SheetTitle>{t('Filter')}</SheetTitle>
            <SheetDescription>
              {t('Filter models by provider, group, type, endpoint, and tags.')}
            </SheetDescription>
          </SheetHeader>
          <div className={sideDrawerFormClassName('gap-0')}>
            <PricingSidebar
              quotaTypeFilter={props.quotaTypeFilter}
              endpointTypeFilter={props.endpointTypeFilter}
              vendorFilter={props.vendorFilter}
              groupFilter={props.groupFilter}
              tagFilter={props.tagFilter}
              onQuotaTypeChange={props.onQuotaTypeChange}
              onEndpointTypeChange={props.onEndpointTypeChange}
              onVendorChange={props.onVendorChange}
              onGroupChange={props.onGroupChange}
              onTagChange={props.onTagChange}
              vendors={props.vendors}
              groups={props.groups}
              groupRatios={props.groupRatios}
              groupDisplayNames={props.groupDisplayNames}
              tags={props.tags}
              models={props.models}
              hasActiveFilters={props.hasActiveFilters}
              onClearFilters={props.onClearFilters}
              className='border-0 bg-transparent p-0 shadow-none'
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
