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
import {
  Check,
  ChevronsUpDown,
  Gift,
  Search,
  Shapes,
  Shuffle,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useMediaQuery } from '@/hooks'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'
import { cn } from '@/lib/utils'

import {
  AUTO_GROUP_FRAME_CLASS_NAME,
  AutoGroupIcon,
  GroupRatioBadge,
} from './auto-group-visuals'

export type ApiKeyGroupOption = {
  value: string
  label: string
  compensation?: boolean
  desc?: string
  ratio?: number | string
  models?: string[]
  availability?: {
    rate: number
    buckets: Array<{
      index: number
      status: string
      hasData: boolean
    }>
  }
}

type ApiKeyGroupComboboxProps = {
  options: ApiKeyGroupOption[]
  value?: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  selectionMode?: 'popover' | 'dialog' | 'inline'
  compactTrigger?: boolean
  triggerAriaLabel?: string
}

function getOptionProvider(option: ApiKeyGroupOption, blendLabel: string) {
  const providers = [
    ...new Map(
      [...(option.models ?? []), option.value, option.label]
        .map(resolveModelProvider)
        .flatMap((provider) => (provider ? [provider] : []))
        .map((provider) => [provider.name, provider] as const)
    ).values(),
  ]
  const provider = providers.length === 1 ? providers[0] : undefined

  return {
    name: providers.length > 1 ? 'Mixed' : (provider?.name ?? 'Other'),
    label:
      providers.length > 1
        ? blendLabel
        : (provider?.label ?? provider?.name ?? 'Other'),
    icon: provider?.icon,
  }
}

type GroupSection = {
  name: string
  label: string
  icon?: string
  options: ApiKeyGroupOption[]
}

function groupCategoryIcon(name: string, icon?: string, size = 18) {
  if (name === 'Auto') return <Shuffle size={size} aria-hidden='true' />
  if (icon) return getLobeIcon(icon, size)
  if (name === 'Mixed') return <Shuffle size={size} aria-hidden='true' />
  return <Shapes size={size} aria-hidden='true' />
}

function availabilityBarClass(status: string, hasData: boolean) {
  if (!hasData) return 'bg-muted-foreground/20'
  if (status === 'red') return 'bg-red-500'
  if (status === 'orange') return 'bg-amber-500'
  return 'bg-emerald-500'
}

const EMPTY_AVAILABILITY = {
  rate: Number.NaN,
  buckets: Array.from({ length: 24 }, (_, index) => ({
    index,
    status: 'empty',
    hasData: false,
  })),
}

export function ApiKeyGroupCombobox({
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  selectionMode = 'popover',
  compactTrigger = false,
  triggerAriaLabel,
}: ApiKeyGroupComboboxProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const inlineTrigger = useRef<HTMLButtonElement>(null)
  const [searchValue, setSearchValue] = useState('')
  const [activeCategory, setActiveCategory] = useState('all')
  const [draftValue, setDraftValue] = useState(value)
  const shouldReduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const selectedOption = options.find((option) => option.value === value)
  const selectedProvider = selectedOption
    ? getOptionProvider(selectedOption, t('Blend'))
    : undefined

  const categorizedOptions = useMemo(() => {
    const categories = new Map<
      string,
      { label: string; icon?: string; options: ApiKeyGroupOption[] }
    >()
    for (const option of options) {
      const provider = getOptionProvider(option, t('Blend'))
      const isAutoOption = selectionMode === 'dialog' && option.value === 'auto'
      const name = isAutoOption ? 'Auto' : provider.name
      const category = categories.get(name) ?? {
        label: isAutoOption ? t('Auto') : provider.label,
        icon: isAutoOption ? undefined : provider.icon,
        options: [],
      }
      category.options.push(option)
      categories.set(name, category)
    }
    return [...categories.entries()].sort(([a], [b]) => {
      if (a === 'Auto') return -1
      if (b === 'Auto') return 1
      if (a === 'Other') return 1
      if (b === 'Other') return -1
      return a.localeCompare(b)
    })
  }, [options, selectionMode, t])

  const shortcuts = options.filter((option) => option.compensation)
  const filteredOptions = useMemo(() => {
    const search = searchValue.trim().toLowerCase()
    let source = options
    if (activeCategory.startsWith('route:')) {
      source = options.filter(
        (option) => option.value === activeCategory.slice(6)
      )
    } else if (activeCategory !== 'all') {
      source =
        categorizedOptions.find(([name]) => name === activeCategory)?.[1]
          .options ?? []
    }
    if (!search) return source

    return source.filter((option) => {
      const ratioText = String(option.ratio ?? '').toLowerCase()
      return (
        option.value.toLowerCase().includes(search) ||
        option.label.toLowerCase().includes(search) ||
        option.desc?.toLowerCase().includes(search) ||
        ratioText.includes(search)
      )
    })
  }, [activeCategory, categorizedOptions, options, searchValue])

  const filteredSections = useMemo<GroupSection[]>(() => {
    if (activeCategory !== 'all') {
      const category = categorizedOptions.find(
        ([name]) => name === activeCategory
      )
      return category
        ? [{ name: category[0], ...category[1], options: filteredOptions }]
        : []
    }

    const filteredValues = new Set(filteredOptions)
    return categorizedOptions.flatMap(([name, category]) => {
      const sectionOptions = category.options.filter((option) =>
        filteredValues.has(option)
      )
      return sectionOptions.length > 0
        ? [{ name, ...category, options: sectionOptions }]
        : []
    })
  }, [activeCategory, categorizedOptions, filteredOptions])

  const handleSelect = (selectedValue: string) => {
    inlineTrigger.current?.focus()
    onValueChange(selectedValue)
    setOpen(false)
    setSearchValue('')
    setActiveCategory('all')
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen) setDraftValue(value)
    if (!nextOpen) {
      setSearchValue('')
      setActiveCategory('all')
    }
  }

  const triggerContent = (
    <>
      <span className='flex min-w-0 flex-1 items-center justify-between gap-2 sm:gap-3'>
        {selectedOption?.value === 'auto' ? (
          <AutoGroupIcon compact={compactTrigger} />
        ) : (
          selectedProvider && (
            <span
              className='flex size-5 shrink-0 items-center justify-center'
              role='img'
              aria-label={selectedProvider.label}
              title={selectedProvider.label}
            >
              {groupCategoryIcon(selectedProvider.name, selectedProvider.icon)}
            </span>
          )
        )}
        <span className='min-w-0'>
          <span className='block truncate font-medium'>
            {selectedOption?.label || placeholder || t('Select a group')}
          </span>
        </span>
        <span className='hidden sm:block'>
          <GroupRatioBadge
            ratio={selectedOption?.ratio}
            isAuto={false}
            shouldReduceMotion={shouldReduceMotion}
          />
        </span>
      </span>
      <ChevronsUpDown
        aria-hidden='true'
        className='size-4 shrink-0 opacity-50'
      />
    </>
  )

  const triggerButton = (
    <Button
      type='button'
      variant='outline'
      role={compactTrigger ? 'button' : 'combobox'}
      aria-expanded={open}
      aria-label={triggerAriaLabel}
      data-auto-group-effect={
        selectedOption?.value === 'auto' ? 'trigger' : undefined
      }
      disabled={disabled}
      className={cn(
        'api-key-group-palette',
        compactTrigger
          ? 'border-border hover:border-primary/60 hover:bg-primary/5 relative h-9 min-h-9 w-full max-w-full justify-between gap-1 rounded-md px-2 py-1 text-start shadow-none transition-colors'
          : 'border-input bg-muted/40 hover:bg-muted/55 hover:text-foreground active:bg-background data-popup-open:border-ring data-popup-open:bg-background data-popup-open:ring-ring/20 relative h-auto min-h-14 w-full justify-between gap-2 rounded-lg px-3 py-2 text-start shadow-none transition-[background-color,border-color,box-shadow] duration-150 data-popup-open:ring-[3px] sm:min-h-20 sm:gap-3 sm:px-4 sm:py-3',
        selectionMode === 'inline' && 'min-h-9 rounded-md py-1.5 sm:min-h-9 sm:py-1.5',
        selectedOption?.value === 'auto' &&
          cn(
            AUTO_GROUP_FRAME_CLASS_NAME,
            'selected-group-edge-glow',
            'hover:border-primary/55 data-popup-open:border-primary/55 data-popup-open:ring-primary/20'
          )
      )}
    />
  )

  if (selectionMode === 'dialog') {
    const draftOption = options.find((option) => option.value === draftValue)
    const draftProvider = draftOption
      ? getOptionProvider(draftOption, t('Blend'))
      : undefined
    let draftIcon = null
    if (draftOption?.value === 'auto') {
      draftIcon = (
        <span className='bg-muted flex size-7 shrink-0 items-center justify-center rounded-md'>
          {groupCategoryIcon('Mixed', undefined, 16)}
        </span>
      )
    } else if (draftProvider) {
      draftIcon = groupCategoryIcon(draftProvider.name, draftProvider.icon, 16)
    }

    return (
      <Dialog
        open={open}
        onOpenChange={handleOpenChange}
        disablePointerDismissal
      >
        <DialogTrigger render={triggerButton}>{triggerContent}</DialogTrigger>
        <DialogContent className='api-key-group-palette flex h-[min(840px,calc(100dvh-3rem))] max-h-[calc(100dvh-3rem)] min-h-0 w-[min(760px,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden rounded-xl p-0 sm:w-[760px] sm:max-w-[760px]'>
          <DialogHeader className='border-b px-5 py-5 pr-12 text-left sm:px-6'>
            <DialogTitle className='text-lg'>{t('Select a group')}</DialogTitle>
            <DialogDescription>
              {t('Choose a group for this API key')}
            </DialogDescription>
          </DialogHeader>
          <div className='flex min-h-0 flex-1 flex-col'>
            <div className='space-y-3 border-b px-4 py-4 sm:px-6'>
              <div className='relative'>
                <Search
                  aria-hidden='true'
                  className='text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2'
                />
                <input
                  type='search'
                  value={searchValue}
                  onChange={(event) => setSearchValue(event.target.value)}
                  placeholder={t('Search groups...')}
                  aria-label={t('Search groups...')}
                  className='border-input bg-background placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 h-10 w-full rounded-md border py-2 pr-3 pl-9 text-sm outline-none focus-visible:ring-3'
                />
              </div>
              <div className='flex flex-wrap items-center gap-2 pb-0.5'>
                <span className='text-muted-foreground mr-1 shrink-0 text-xs font-medium'>
                  {t('Groups')}
                </span>
                {shortcuts.map((option) => (
                  <Button
                    key={option.value}
                    type='button'
                    size='sm'
                    variant='outline'
                    aria-pressed={activeCategory === `route:${option.value}`}
                    className='aria-pressed:border-primary aria-pressed:text-primary h-8 max-w-full gap-1.5 rounded-md px-3'
                    onClick={() => {
                      setSearchValue('')
                      setActiveCategory(`route:${option.value}`)
                      setDraftValue(option.value)
                    }}
                  >
                    <Gift aria-hidden='true' />
                    <span className='truncate'>{option.label}</span>
                  </Button>
                ))}
                <Button
                  type='button'
                  size='sm'
                  variant={activeCategory === 'all' ? 'default' : 'outline'}
                  className='h-8 shrink-0 rounded-md px-3'
                  onClick={() => setActiveCategory('all')}
                >
                  {t('All')}
                  <span className='ml-1 text-xs opacity-75'>
                    {options.length}
                  </span>
                </Button>
                {categorizedOptions.map(([name, category]) => (
                  <Button
                    key={name}
                    type='button'
                    size='sm'
                    variant={activeCategory === name ? 'default' : 'outline'}
                    className='h-8 shrink-0 rounded-md px-3'
                    onClick={() => setActiveCategory(name)}
                  >
                    {groupCategoryIcon(name, category.icon, 14)}
                    {category.label}
                    <span className='ml-1 text-xs opacity-75'>
                      {category.options.length}
                    </span>
                  </Button>
                ))}
                <span className='text-muted-foreground ml-auto shrink-0 text-xs tabular-nums'>
                  {filteredOptions.length} / {options.length}
                </span>
              </div>
            </div>
            <div
              className='min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-4 sm:px-6'
              onWheel={(event) => event.stopPropagation()}
              onTouchMove={(event) => event.stopPropagation()}
            >
              {filteredOptions.length === 0 ? (
                <div className='text-muted-foreground py-12 text-center text-sm'>
                  {t('No group found.')}
                </div>
              ) : (
                filteredOptions.map((option) => {
                  const provider = getOptionProvider(option, t('Blend'))
                  const isSelected = draftValue === option.value
                  const availability = option.availability ?? EMPTY_AVAILABILITY
                  return (
                    <button
                      key={option.value}
                      type='button'
                      aria-pressed={isSelected}
                      data-auto-group-effect={
                        isSelected && option.value === 'auto'
                          ? 'option'
                          : undefined
                      }
                      onClick={() => setDraftValue(option.value)}
                      className={cn(
                        'border-input bg-background hover:bg-muted/50 flex min-h-[108px] w-full flex-col items-stretch gap-3 rounded-lg border px-4 py-4 text-left transition-colors sm:px-5',
                        isSelected && 'border-primary/55 bg-primary/5',
                        isSelected &&
                          option.value === 'auto' &&
                          cn(
                            AUTO_GROUP_FRAME_CLASS_NAME,
                            'selected-group-edge-glow'
                          )
                      )}
                    >
                      <span className='flex w-full items-center gap-4'>
                        {option.value === 'auto' ? (
                          <span
                            className='bg-muted flex size-9 shrink-0 items-center justify-center rounded-md'
                            role='img'
                            aria-label={t('Mixed')}
                            title={t('Mixed')}
                          >
                            {groupCategoryIcon('Mixed', undefined, 20)}
                          </span>
                        ) : (
                          <span
                            className='bg-muted flex size-9 shrink-0 items-center justify-center rounded-md'
                            role='img'
                            aria-label={provider.label}
                            title={provider.label}
                          >
                            {groupCategoryIcon(
                              provider.name,
                              provider.icon,
                              20
                            )}
                          </span>
                        )}
                        <span className='min-w-0 flex-1'>
                          <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                            <span className='truncate font-medium'>
                              {option.label}
                            </span>
                            <span className='text-muted-foreground text-xs'>
                              {provider.label}
                            </span>
                          </span>
                        </span>
                        <GroupRatioBadge
                          ratio={option.ratio}
                          isAuto={false}
                          shouldReduceMotion={shouldReduceMotion}
                        />
                        {isSelected && (
                          <Check
                            aria-hidden='true'
                            className='text-primary size-4 shrink-0'
                          />
                        )}
                      </span>
                      <span className='border-border/70 grid w-full grid-cols-[112px_minmax(0,1fr)_52px] items-center gap-3 border-t pt-3 pb-1'>
                        <span className='text-muted-foreground shrink-0 text-[11px]'>
                          {t('Availability (last 24h)')}
                        </span>
                        <span
                          className='mb-1 grid h-3 min-w-0 grid-cols-[repeat(24,minmax(0,1fr))] items-stretch gap-1 overflow-hidden'
                          aria-hidden='true'
                        >
                          {availability.buckets.map((bucket) => (
                            <span
                              key={bucket.index}
                              className={cn(
                                'min-w-0 w-full',
                                availabilityBarClass(
                                  bucket.status,
                                  bucket.hasData
                                )
                              )}
                            />
                          ))}
                        </span>
                        <span className='w-12 shrink-0 text-right font-mono text-xs font-semibold text-emerald-600 tabular-nums dark:text-emerald-400'>
                          {Number.isFinite(availability.rate)
                            ? `${availability.rate.toFixed(1)}%`
                            : '--'}
                        </span>
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </div>
          <DialogFooter className='bg-muted/20 !mx-0 !mb-0 min-h-14 shrink-0 flex-row items-center gap-4 border-t px-5 pt-3 pb-4 sm:justify-between'>
            <span className='text-muted-foreground flex min-w-0 flex-1 items-center gap-2 text-sm'>
              <span className='shrink-0'>{t('Selected')}:</span>
              {draftIcon}
              <span className='truncate'>
                {draftOption?.label ?? t('Select a group')}
              </span>
            </span>
            <span className='flex shrink-0 gap-2'>
              <Button
                type='button'
                variant='outline'
                onClick={() => handleOpenChange(false)}
              >
                {t('Cancel')}
              </Button>
              <Button
                type='button'
                disabled={!draftValue}
                onClick={() => draftValue && handleSelect(draftValue)}
              >
                {t('Confirm')}
              </Button>
            </span>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  const choices = (
    <Command shouldFilter={false}>
      <CommandInput
        autoFocus={selectionMode === 'inline'}
        placeholder={t('Search...')}
        value={searchValue}
        onValueChange={setSearchValue}
      />
      <div className='flex min-w-0 flex-wrap items-center gap-1.5 overflow-x-hidden border-b px-2 py-2'>
        <span className='text-muted-foreground mr-0.5 shrink-0 text-xs font-medium'>
          {t('Groups')}
        </span>
        <Button
          type='button'
          size='sm'
          variant={activeCategory === 'all' ? 'default' : 'outline'}
          className='h-7 rounded-md px-2.5 text-xs'
          onClick={() => setActiveCategory('all')}
        >
          {t('All')}{' '}
          <Badge variant='secondary' className='ml-1 px-1.5'>
            {options.length}
          </Badge>
        </Button>
        {categorizedOptions.map(([name, category]) => (
          <Button
            key={name}
            type='button'
            size='sm'
            variant={activeCategory === name ? 'default' : 'outline'}
            className='h-7 rounded-md px-2.5 text-xs'
            onClick={() => setActiveCategory(name)}
          >
            {groupCategoryIcon(name, category.icon, 14)}
            {category.label}
            <Badge variant='secondary' className='ml-1 px-1.5'>
              {category.options.length}
            </Badge>
          </Button>
        ))}
      </div>
      <CommandList className='max-h-[360px]'>
        <CommandEmpty>{t('No group found.')}</CommandEmpty>
        {filteredSections.map((section) => (
          <div key={section.name}>
            {activeCategory === 'all' && (
              <div className='flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium'>
                {groupCategoryIcon(section.name, section.icon, 14)}
                <span>{section.label}</span>
                <Badge variant='secondary' className='px-1.5'>
                  {section.options.length}
                </Badge>
              </div>
            )}
            <CommandGroup>
              {section.options.map((option) => {
                const provider = getOptionProvider(option, t('Blend'))
                const isSelected = value === option.value

                return (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    data-auto-group-effect={
                      isSelected ? 'option' : undefined
                    }
                    onSelect={() => handleSelect(option.value)}
                    className={cn(
                      'data-[selected=true]:bg-muted relative items-center gap-2 rounded-lg px-3 py-3 transition-colors',
                      isSelected &&
                        cn(
                          AUTO_GROUP_FRAME_CLASS_NAME,
                          'selected-group-edge-glow',
                          'border-primary/35 data-[selected=true]:border-primary/55'
                        )
                    )}
                  >
                    {option.value === 'auto' ? (
                      <AutoGroupIcon />
                    ) : (
                      <span
                        className='flex size-5 shrink-0 items-center justify-center self-center'
                        role='img'
                        aria-label={provider.label}
                        title={provider.label}
                      >
                        {groupCategoryIcon(provider.name, provider.icon)}
                      </span>
                    )}
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate font-medium'>
                        {option.label}
                      </span>
                    </span>
                    <GroupRatioBadge
                      ratio={option.ratio}
                      isAuto={false}
                      shouldReduceMotion={shouldReduceMotion}
                    />
                    {isSelected && (
                      <Check
                        aria-hidden='true'
                        className='text-primary size-4 shrink-0'
                      />
                    )}
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </div>
        ))}
      </CommandList>
    </Command>
  )

  if (selectionMode === 'inline') {
    return (
      <Collapsible open={open} onOpenChange={handleOpenChange} className='grid min-w-0 gap-1'>
        <CollapsibleTrigger
          ref={inlineTrigger}
          disabled={disabled}
          render={triggerButton}
        >
          {triggerContent}
        </CollapsibleTrigger>
        <CollapsibleContent
          className='overflow-hidden rounded-md border'
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            event.stopPropagation()
            handleOpenChange(false)
            inlineTrigger.current?.focus()
          }}
        >
          {choices}
        </CollapsibleContent>
      </Collapsible>
    )
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger render={triggerButton}>{triggerContent}</PopoverTrigger>
      <PopoverContent
        className='api-key-group-palette data-closed:zoom-out-100 data-open:zoom-in-100 data-[side=bottom]:slide-in-from-top-0 data-[side=left]:slide-in-from-right-0 data-[side=right]:slide-in-from-left-0 data-[side=top]:slide-in-from-bottom-0 w-[var(--anchor-width)] overflow-hidden rounded-xl p-0 shadow-lg data-closed:duration-75 data-open:duration-100'
        onWheel={(event) => event.stopPropagation()}
        onTouchMove={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {choices}
      </PopoverContent>
    </Popover>
  )
}
