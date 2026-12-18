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
import { Radio as RadioPrimitive } from '@base-ui/react/radio'
import { RadioGroup as Radio } from '@base-ui/react/radio-group'
import { useQueryClient } from '@tanstack/react-query'
import { CircleCheck, RotateCcw } from 'lucide-react'
import { useEffect, useState, type SVGProps } from 'react'
import { useTranslation } from 'react-i18next'

import { IconDir } from '@/assets/custom/icon-dir'
import { IconLayoutCompact } from '@/assets/custom/icon-layout-compact'
import { IconLayoutDefault } from '@/assets/custom/icon-layout-default'
import { IconLayoutFull } from '@/assets/custom/icon-layout-full'
import { IconSidebarFloating } from '@/assets/custom/icon-sidebar-floating'
import { IconSidebarInset } from '@/assets/custom/icon-sidebar-inset'
import { IconSidebarSidebar } from '@/assets/custom/icon-sidebar-sidebar'
import { IconThemeDark } from '@/assets/custom/icon-theme-dark'
import { IconThemeLight } from '@/assets/custom/icon-theme-light'
import { IconThemeSystem } from '@/assets/custom/icon-theme-system'
import {
  sideDrawerContentClassName,
  sideDrawerFooterClassName,
  sideDrawerFormClassName,
  sideDrawerHeaderClassName,
} from '@/components/drawer-layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { useDirection } from '@/context/direction-provider'
import { type Collapsible, useLayout } from '@/context/layout-provider'
import { useSiteTheme, type SiteTheme } from '@/context/site-theme-provider'
import { useThemeCustomization } from '@/context/theme-customization-provider'
import { useTheme } from '@/context/theme-provider'
import { useUpdateOption } from '@/features/system-settings/hooks/use-update-option'
import { ROLE } from '@/lib/roles'
import {
  STATUS_QUERY_KEY,
  writeCachedStatus,
  type StatusData,
} from '@/lib/status-query'
import {
  DESK_BLUE,
  isHexColor,
  type ContentLayout,
  THEME_PRESETS,
  type ThemePreset,
  type ThemeRadius,
} from '@/lib/theme-customization'
import { THEME_STORAGE_KEYS, writeThemePreference } from '@/lib/theme-storage'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { ThemeSwitch } from './theme-switch'
import { useSidebar } from './ui/sidebar'

const Item = RadioPrimitive.Root

function useThemeField<K extends keyof SiteTheme>(
  field: K,
  localChange: (value: SiteTheme[K]) => void
) {
  const { patchDraft } = useSiteTheme()
  return (value: SiteTheme[K]) => {
    if (patchDraft) patchDraft({ [field]: value })
    else localChange(value)
  }
}

export function ConfigDrawer() {
  const { t } = useTranslation()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [invalidAccent, setInvalidAccent] = useState(false)
  const role = useAuthStore((s) => s.auth.user?.role ?? 0)
  const isRoot = role >= ROLE.SUPER_ADMIN
  const { saved, draft, setDraft } = useSiteTheme()
  const canEdit = isRoot || (!saved && role >= ROLE.ADMIN)
  const { open, setOpen } = useSidebar()
  const { dir, resetDir } = useDirection()
  const { theme, resetTheme } = useTheme()
  const { variant, collapsible, resetLayout } = useLayout()
  const { customization, customAccent, resetCustomization } =
    useThemeCustomization()
  const update = useUpdateOption()
  const client = useQueryClient()

  // A preview belongs to this drawer only. Never keep it across sign-out.
  useEffect(() => () => setDraft(null), [setDraft])

  const showSettings = (preset?: ThemePreset) => {
    if (isRoot) {
      const collapsedLayout = collapsible === 'offcanvas' ? 'offcanvas' : 'icon'
      const current: SiteTheme = saved ?? {
        mode: theme,
        preset: customization.preset,
        accent: customAccent,
        radius: customization.radius,
        variant,
        contentLayout: customization.contentLayout,
        layout: open ? 'default' : collapsedLayout,
        dir,
      }
      setDraft(preset ? { ...current, preset } : current)
    }
    setInvalidAccent(false)
    setSettingsOpen(true)
  }
  const close = () => {
    setDraft(null)
    setSettingsOpen(false)
  }
  const handleReset = () => {
    if (isRoot) {
      setInvalidAccent(false)
      setDraft({
        mode: 'system',
        preset: 'default',
        accent: DESK_BLUE,
        radius: 'default',
        layout: 'default',
        variant: 'sidebar',
        contentLayout: 'full',
        dir: 'ltr',
      })
      return
    }
    setOpen(true)
    resetDir()
    resetTheme()
    resetLayout()
    resetCustomization()
  }
  const save = () => {
    if (!isRoot || !draft || update.isPending) return
    update.mutate(
      { key: 'SiteTheme', value: JSON.stringify(draft) },
      {
        onSuccess: () => {
          // Keep the page and the next cold start in sync even on a slow status read.
          const next = client.setQueryData<StatusData | null>(
            STATUS_QUERY_KEY,
            (current) =>
              current && {
                ...current,
                site_theme: draft,
                site_corner_radius: draft.radius,
              }
          )
          if (next) writeCachedStatus(next)
          if (saved?.mode === draft.mode) resetTheme()
          else {
            writeThemePreference(
              `${THEME_STORAGE_KEYS.mode}:site:${draft.mode}`,
              null
            )
          }
          close()
        },
      }
    )
  }

  return (
    <Sheet
      open={settingsOpen && canEdit}
      onOpenChange={(next) => {
        if (update.isPending) return
        if (next) showSettings()
        else close()
      }}
    >
      <ThemeSwitch
        onOpenSettings={canEdit ? () => showSettings() : undefined}
        onPreviewPreset={isRoot ? showSettings : undefined}
      />
      <SheetContent className={sideDrawerContentClassName('sm:max-w-md')}>
        <SheetHeader className={sideDrawerHeaderClassName()}>
          <SheetTitle>{t('Theme Settings')}</SheetTitle>
          <SheetDescription id='config-drawer-description'>
            {isRoot
              ? t(
                  'Preview changes here. Saving applies this theme to all users.'
                )
              : t('Adjust the appearance and layout to suit your preferences.')}
          </SheetDescription>
        </SheetHeader>
        <div className={sideDrawerFormClassName()} inert={update.isPending}>
          <ThemeConfig />
          <PresetConfig onInvalidAccent={setInvalidAccent} />
          {isRoot && <RadiusConfig />}
          <SidebarConfig />
          <LayoutConfig />
          <ContentLayoutConfig />
          <DirConfig />
        </div>
        <SheetFooter
          className={sideDrawerFooterClassName(isRoot ? '' : 'grid-cols-1')}
        >
          <Button
            tone='warning'
            variant='outline'
            onClick={handleReset}
            disabled={update.isPending}
            aria-label={t('Reset all settings to default values')}
          >
            {t('Reset')}
          </Button>
          {isRoot && (
            <Button
              onClick={save}
              disabled={
                !draft ||
                update.isPending ||
                (draft.preset === 'custom' && invalidAccent)
              }
            >
              {update.isPending ? t('Saving...') : t('Save')}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function SectionTitle(props: {
  title: string
  showReset?: boolean
  onReset?: () => void
  className?: string
}) {
  return (
    <div
      className={cn(
        'text-muted-foreground mb-2 flex items-center gap-2 text-sm font-semibold',
        props.className
      )}
    >
      {props.title}
      {props.showReset && props.onReset && (
        <Button
          size='icon'
          variant='secondary'
          className='size-4'
          onClick={props.onReset}
          aria-label='Reset'
        >
          <RotateCcw className='size-3' aria-hidden='true' />
        </Button>
      )}
    </div>
  )
}

function RadioGroupItem(props: {
  item: {
    value: string
    label: string
    icon: (props: SVGProps<SVGSVGElement>) => React.ReactElement
  }
  isTheme?: boolean
}) {
  const isTheme = props.isTheme ?? false
  return (
    <Item
      value={props.item.value}
      className={cn('group outline-none', 'transition duration-200 ease-in')}
      aria-label={`Select ${props.item.label.toLowerCase()}`}
      aria-describedby={`${props.item.value}-description`}
    >
      <div
        className={cn(
          'ring-border relative rounded-md ring-[1px]',
          'group-data-checked:ring-brand group-data-checked:shadow-2xl',
          'group-focus-visible:ring-2'
        )}
        role='img'
        aria-hidden='false'
        aria-label={`${props.item.label} option preview`}
      >
        <CircleCheck
          className={cn(
            'fill-brand size-6 stroke-white',
            'group-data-unchecked:hidden',
            'absolute top-0 right-0 translate-x-1/2 -translate-y-1/2'
          )}
          aria-hidden='true'
        />
        <props.item.icon
          className={cn(
            !isTheme &&
              'stroke-brand fill-brand group-data-unchecked:stroke-muted-foreground group-data-unchecked:fill-muted-foreground'
          )}
          aria-hidden='true'
        />
      </div>
      <div
        className='mt-1 text-xs'
        id={`${props.item.value}-description`}
        aria-live='polite'
      >
        {props.item.label}
      </div>
    </Item>
  )
}

function ThemeConfig() {
  const { t } = useTranslation()
  const { defaultTheme, theme, setTheme: changeTheme } = useTheme()
  const setTheme = useThemeField('mode', changeTheme)
  return (
    <div>
      <SectionTitle
        title={t('Theme')}
        showReset={theme !== defaultTheme}
        onReset={() => setTheme(defaultTheme)}
      />
      <Radio
        value={theme}
        onValueChange={setTheme}
        className='grid w-full max-w-md grid-cols-3 gap-4'
        aria-label={t('Select theme preference')}
        aria-describedby='theme-description'
      >
        {[
          { value: 'system', label: t('System'), icon: IconThemeSystem },
          { value: 'light', label: t('Light'), icon: IconThemeLight },
          { value: 'dark', label: t('Dark'), icon: IconThemeDark },
        ].map((item) => (
          <RadioGroupItem key={item.value} item={item} isTheme />
        ))}
      </Radio>
      <div id='theme-description' className='sr-only'>
        {t('Choose between system preference, light mode, or dark mode')}
      </div>
    </div>
  )
}

function PresetConfig({
  onInvalidAccent,
}: {
  onInvalidAccent: (invalid: boolean) => void
}) {
  const { t } = useTranslation()
  const {
    defaults,
    customization,
    setPreset: changePreset,
    customAccent,
    setCustomAccent,
  } = useThemeCustomization()
  const { patchDraft } = useSiteTheme()
  const setPreset = useThemeField('preset', changePreset)
  const setAccent = useThemeField('accent', setCustomAccent)
  return (
    <div>
      <SectionTitle
        title={t('Color preset')}
        showReset={customization.preset !== defaults.preset}
        onReset={() => setPreset(defaults.preset)}
      />
      <Radio
        value={customization.preset}
        onValueChange={(v) => {
          onInvalidAccent(false)
          setPreset(v as ThemePreset)
        }}
        className='grid w-full grid-cols-4 gap-3'
        aria-label={t('Select color preset')}
      >
        {THEME_PRESETS.map((preset) => (
          <Item
            key={preset.value}
            value={preset.value}
            className='group flex flex-col items-stretch outline-none'
            aria-label={t(`preset.${preset.value}`)}
          >
            <div
              className={cn(
                'ring-border relative h-12 rounded-md ring-[1px] transition',
                'group-data-checked:ring-brand group-data-checked:shadow-md',
                'group-focus-visible:ring-2',
                'group-hover:ring-brand/60'
              )}
            >
              <div
                aria-hidden='true'
                className='absolute inset-0 rounded-md'
                style={{
                  background: `linear-gradient(135deg, ${preset.value === 'custom' ? customAccent : preset.swatches[0]}, ${preset.swatches[1]})`,
                }}
              />
              <CircleCheck
                className={cn(
                  'fill-brand absolute top-0 right-0 z-10 size-5 translate-x-1/2 -translate-y-1/2 stroke-white',
                  'group-data-unchecked:hidden'
                )}
                aria-hidden='true'
              />
            </div>
            <div className='mt-1.5 truncate text-center text-xs'>
              {t(`preset.${preset.value}`)}
            </div>
          </Item>
        ))}
      </Radio>
      {customization.preset === 'custom' && (
        <CustomAccentControl
          color={customAccent}
          onChange={setAccent}
          onPreview={
            patchDraft
              ? (value) => {
                  const valid = isHexColor(value)
                  onInvalidAccent(!valid)
                  if (valid) setAccent(value)
                }
              : undefined
          }
        />
      )}
    </div>
  )
}

export function CustomAccentControl(props: {
  color: string
  onChange: (value: string) => void
  onPreview?: (value: string) => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(props.color)
  const invalid = !isHexColor(draft)
  const change = (value: string) => {
    const next = value.startsWith('#') ? value : `#${value}`
    setDraft(next)
    props.onPreview?.(next)
  }
  return (
    <div className='mt-4 space-y-2 rounded-md border p-3'>
      <div className='flex items-center gap-2'>
        <label
          className='me-auto text-sm font-medium'
          htmlFor='theme-accent-picker'
        >
          {t('Custom color')}
        </label>
        <input
          id='theme-accent-picker'
          className='size-9 shrink-0 cursor-pointer rounded border bg-transparent p-0.5'
          type='color'
          value={invalid ? props.color : draft}
          onChange={(event) => change(event.target.value)}
        />
        <Input
          value={draft}
          aria-label={t('Hex color')}
          aria-invalid={invalid}
          maxLength={7}
          autoComplete='off'
          spellCheck={false}
          className='w-24 font-mono text-sm'
          onChange={(e) => change(e.target.value.trim())}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !invalid) {
              event.preventDefault()
              props.onChange(draft)
            }
          }}
        />
        {!props.onPreview && (
          <Button
            size='sm'
            disabled={invalid || draft === props.color}
            onClick={() => props.onChange(draft)}
          >
            {t('Apply')}
          </Button>
        )}
      </div>
      <p className='text-muted-foreground text-xs leading-5'>
        {invalid
          ? t('Enter a six-digit hex color')
          : t(
              'Color brightness adjusts for readability in light and dark modes.'
            )}
      </p>
    </div>
  )
}

const RADIUS_OPTIONS: { value: ThemeRadius; label: string; preview: string }[] =
  [
    { value: 'none', label: '0', preview: '0' },
    { value: 'default', label: '0.2', preview: '0.2rem' },
    { value: '0.3', label: '0.3', preview: '0.3rem' },
    { value: '0.4', label: '0.4', preview: '0.4rem' },
    { value: '0.5', label: '0.5', preview: '0.5rem' },
    { value: '0.6', label: '0.6', preview: '0.6rem' },
  ]

function RadiusConfig() {
  const { t } = useTranslation()
  const {
    defaults,
    customization,
    setRadius: changeRadius,
  } = useThemeCustomization()
  const setRadius = useThemeField('radius', changeRadius)
  return (
    <div>
      <SectionTitle
        title={t('Border radius')}
        showReset={customization.radius !== defaults.radius}
        onReset={() => setRadius(defaults.radius)}
      />
      <Radio
        value={customization.radius}
        onValueChange={(v) => setRadius(v as ThemeRadius)}
        className='grid w-full grid-cols-3 gap-2'
        aria-label={t('Select border radius')}
      >
        {RADIUS_OPTIONS.map((option) => (
          <Item
            key={option.value}
            value={option.value}
            className='group flex flex-col items-stretch outline-none'
            aria-label={
              option.value === 'default' ? t('System default') : option.label
            }
          >
            <div
              className={cn(
                'ring-border relative h-12 rounded-md ring-[1px] transition',
                'group-data-checked:ring-brand group-data-checked:shadow-md',
                'group-focus-visible:ring-2',
                'group-hover:ring-brand/60'
              )}
            >
              <CircleCheck
                className={cn(
                  'fill-brand absolute top-0 right-0 z-10 size-5 translate-x-1/2 -translate-y-1/2 stroke-white',
                  'group-data-unchecked:hidden'
                )}
                aria-hidden='true'
              />
              <span
                aria-hidden='true'
                className='border-foreground/70 absolute top-2.5 left-2.5 size-3.5 border-t-[1.5px] border-l-[1.5px]'
                style={{ borderTopLeftRadius: option.preview }}
              />
            </div>
            <div className='mt-1.5 text-center text-xs'>{option.label}</div>
          </Item>
        ))}
      </Radio>
    </div>
  )
}

function SidebarConfig() {
  const { t } = useTranslation()
  const { defaultVariant, variant, setVariant: changeVariant } = useLayout()
  const setVariant = useThemeField('variant', changeVariant)
  return (
    <div className='max-md:hidden'>
      <SectionTitle
        title={t('Sidebar')}
        showReset={defaultVariant !== variant}
        onReset={() => setVariant(defaultVariant)}
      />
      <Radio
        value={variant}
        onValueChange={setVariant}
        className='grid w-full max-w-md grid-cols-3 gap-4'
        aria-label={t('Select sidebar style')}
        aria-describedby='sidebar-description'
      >
        {[
          { value: 'inset', label: t('Inset'), icon: IconSidebarInset },
          {
            value: 'floating',
            label: t('Floating'),
            icon: IconSidebarFloating,
          },
          { value: 'sidebar', label: t('Sidebar'), icon: IconSidebarSidebar },
        ].map((item) => (
          <RadioGroupItem key={item.value} item={item} />
        ))}
      </Radio>
      <div id='sidebar-description' className='sr-only'>
        {t('Choose between inset, floating, or standard sidebar layout')}
      </div>
    </div>
  )
}

function LayoutConfig() {
  const { t } = useTranslation()
  const { open, setOpen } = useSidebar()
  const { defaultCollapsible, collapsible, setCollapsible } = useLayout()

  const { draft, patchDraft } = useSiteTheme()
  const radioState = draft?.layout ?? (open ? 'default' : collapsible)

  return (
    <div className='max-md:hidden'>
      <SectionTitle
        title={t('Layout')}
        showReset={radioState !== 'default'}
        onReset={() => {
          if (patchDraft) return patchDraft({ layout: 'default' })
          setOpen(true)
          setCollapsible(defaultCollapsible)
        }}
      />
      <Radio
        value={radioState}
        onValueChange={(v) => {
          if (patchDraft && v !== 'none') {
            return patchDraft({ layout: v as SiteTheme['layout'] })
          }
          if (v === 'default') {
            setOpen(true)
            return
          }
          setOpen(false)
          setCollapsible(v as Collapsible)
        }}
        className='grid w-full max-w-md grid-cols-3 gap-4'
        aria-label={t('Select layout style')}
        aria-describedby='layout-description'
      >
        {[
          { value: 'default', label: t('Default'), icon: IconLayoutDefault },
          { value: 'icon', label: t('Compact'), icon: IconLayoutCompact },
          {
            value: 'offcanvas',
            label: t('Full layout'),
            icon: IconLayoutFull,
          },
        ].map((item) => (
          <RadioGroupItem key={item.value} item={item} />
        ))}
      </Radio>
      <div id='layout-description' className='sr-only'>
        {t(
          'Choose between default expanded, compact icon-only, or full layout mode'
        )}
      </div>
    </div>
  )
}

function ContentLayoutConfig() {
  const { t } = useTranslation()
  const {
    defaults,
    customization,
    setContentLayout: changeLayout,
  } = useThemeCustomization()
  const setContentLayout = useThemeField('contentLayout', changeLayout)
  return (
    <div className='max-md:hidden'>
      <SectionTitle
        title={t('Content width')}
        showReset={customization.contentLayout !== defaults.contentLayout}
        onReset={() => setContentLayout(defaults.contentLayout)}
      />
      <Radio
        value={customization.contentLayout}
        onValueChange={(v) => setContentLayout(v as ContentLayout)}
        className='grid w-full grid-cols-2 gap-4'
        aria-label={t('Select content width')}
      >
        {[
          { value: 'full', label: t('Full width') },
          { value: 'centered', label: t('Centered') },
        ].map((option) => (
          <Item
            key={option.value}
            value={option.value}
            className='group flex flex-col items-stretch outline-none'
            aria-label={option.label}
          >
            <div
              className={cn(
                'ring-border relative h-12 rounded-md ring-[1px] transition',
                'group-data-checked:ring-brand group-data-checked:shadow-md',
                'group-focus-visible:ring-2',
                'group-hover:ring-brand/60'
              )}
            >
              <CircleCheck
                className={cn(
                  'fill-brand absolute top-0 right-0 z-10 size-5 translate-x-1/2 -translate-y-1/2 stroke-white',
                  'group-data-unchecked:hidden'
                )}
                aria-hidden='true'
              />
              <ContentLayoutPreview centered={option.value === 'centered'} />
            </div>
            <div className='mt-1.5 truncate text-center text-xs'>
              {option.label}
            </div>
          </Item>
        ))}
      </Radio>
    </div>
  )
}

/**
 * Mini "page" mock used as the visual preview for content-width options.
 * `full` fills horizontally, `centered` clamps the body to a narrow column.
 */
function ContentLayoutPreview(props: { centered: boolean }) {
  return (
    <div aria-hidden='true' className='absolute inset-2 flex flex-col gap-1.5'>
      <span className='bg-foreground/40 block h-1.5 w-full rounded-sm' />
      <div
        className={cn(
          'flex flex-1 flex-col gap-1',
          props.centered ? 'mx-auto w-1/2' : 'w-full'
        )}
      >
        <span className='bg-foreground/60 block h-[2px] w-full rounded-full' />
        <span className='bg-foreground/60 block h-[2px] w-3/4 rounded-full' />
      </div>
    </div>
  )
}

function DirConfig() {
  const { t } = useTranslation()
  const { defaultDir, dir, setDir: changeDir } = useDirection()
  const setDir = useThemeField('dir', changeDir)
  return (
    <div>
      <SectionTitle
        title={t('Direction')}
        showReset={defaultDir !== dir}
        onReset={() => setDir(defaultDir)}
      />
      <Radio
        value={dir}
        onValueChange={setDir}
        className='grid w-full max-w-md grid-cols-3 gap-4'
        aria-label={t('Select site direction')}
        aria-describedby='direction-description'
      >
        {[
          {
            value: 'ltr',
            label: t('Left to Right'),
            icon: (props: SVGProps<SVGSVGElement>) => (
              <IconDir dir='ltr' {...props} />
            ),
          },
          {
            value: 'rtl',
            label: t('Right to Left'),
            icon: (props: SVGProps<SVGSVGElement>) => (
              <IconDir dir='rtl' {...props} />
            ),
          },
        ].map((item) => (
          <RadioGroupItem key={item.value} item={item} />
        ))}
      </Radio>
      <div id='direction-description' className='sr-only'>
        {t('Choose between left-to-right or right-to-left site direction')}
      </div>
    </div>
  )
}
