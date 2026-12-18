import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { UserGroupIcon } from '@/components/user-group-icon'

import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

type GroupIconSettingsSectionProps = {
  defaultValues: {
    UserGroupIcons: string
    GroupRatio: string
    TopupGroupRatio: string
    UserUsableGroups: string
    GroupRatioDiscounts: string
    GroupGroupRatio: string
    TopupGroupCreditRatio: string
    UserGroupDisplayNames: string
  }
}

type Values = {
  group: string
}

function parseObject(value: string | undefined) {
  const next: Record<string, string> = {}
  try {
    const parsed = JSON.parse(value || '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return next
    }
    for (const [key, rawValue] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      const normalizedKey = String(key || '').trim()
      if (!normalizedKey) continue
      next[normalizedKey] = String(rawValue ?? '').trim()
    }
  } catch {
    return next
  }
  return next
}

function normalizeGroupKey(value: string) {
  return String(value || '')
    .trim()
    .toLowerCase()
}

function collectGroupNames(
  defaultValues: GroupIconSettingsSectionProps['defaultValues']
) {
  const names = new Map<string, string>()
  // Only explicitly configured icon entries belong in this editor.  Group
  // pricing/rate settings must not turn every existing group into a required
  // icon row.
  const sources = [defaultValues.UserGroupIcons]

  for (const source of sources) {
    try {
      const parsed = JSON.parse(source || '{}')
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        continue
      for (const key of Object.keys(parsed)) {
        const trimmed = String(key || '').trim()
        if (!trimmed) continue
        const normalized = normalizeGroupKey(trimmed)
        if (!names.has(normalized)) {
          names.set(normalized, trimmed)
        }
      }
    } catch {
      // ignore malformed optional config
    }
  }

  return [...names.values()].sort((a, b) => a.localeCompare(b))
}

export function GroupIconSettingsSection({
  defaultValues,
}: GroupIconSettingsSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const [groupDraft, setGroupDraft] = useState('')
  const [groupIcons, setGroupIcons] = useState<Record<string, string>>(() =>
    parseObject(defaultValues.UserGroupIcons)
  )
  const [visibleGroups, setVisibleGroups] = useState<string[]>(() =>
    collectGroupNames(defaultValues)
  )

  const schema = useMemo(
    () =>
      z.object({
        group: z.string().trim().min(1, t('Required')),
      }),
    [t]
  )
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { group: '' },
  })

  const displayNames = useMemo(
    () => parseObject(defaultValues.UserGroupDisplayNames),
    [defaultValues.UserGroupDisplayNames]
  )
  const initialIcons = useMemo(
    () => parseObject(defaultValues.UserGroupIcons),
    [defaultValues.UserGroupIcons]
  )
  const initialGroups = useMemo(
    () => collectGroupNames(defaultValues),
    [
      defaultValues.GroupRatio,
      defaultValues.TopupGroupRatio,
      defaultValues.UserUsableGroups,
      defaultValues.GroupRatioDiscounts,
      defaultValues.GroupGroupRatio,
      defaultValues.TopupGroupCreditRatio,
      defaultValues.UserGroupDisplayNames,
      defaultValues.UserGroupIcons,
    ]
  )
  const initialSnapshot = useMemo(
    () => JSON.stringify(initialIcons),
    [initialIcons]
  )

  useEffect(() => {
    setGroupIcons(initialIcons)
    setVisibleGroups(initialGroups)
    setGroupDraft('')
    form.reset({ group: '' })
  }, [form, initialGroups, initialIcons])

  const currentSnapshot = useMemo(
    () => JSON.stringify(groupIcons),
    [groupIcons]
  )
  const isDirty =
    currentSnapshot !== initialSnapshot ||
    visibleGroups.join('\u0000') !== initialGroups.join('\u0000')

  const addGroup = () => {
    const group = groupDraft.trim()
    if (!group) return
    const normalized = normalizeGroupKey(group)
    if (visibleGroups.some((item) => normalizeGroupKey(item) === normalized)) {
      setGroupDraft('')
      form.reset({ group: '' })
      return
    }

    setVisibleGroups((prev) =>
      [...prev, group].sort((a, b) => a.localeCompare(b))
    )
    setGroupIcons((prev) => ({ ...prev, [group]: prev[group] ?? '' }))
    setGroupDraft('')
    form.reset({ group: '' })
  }

  const removeGroup = (group: string) => {
    setVisibleGroups((prev) =>
      prev.filter(
        (item) => normalizeGroupKey(item) !== normalizeGroupKey(group)
      )
    )
    setGroupIcons((prev) => {
      const next = { ...prev }
      delete next[group]
      return next
    })
  }

  const saveGroupIcons = async () => {
    const payload = JSON.stringify(
      Object.fromEntries(
        Object.entries(groupIcons).filter(([, value]) =>
          String(value || '').trim()
        )
      ),
      null,
      2
    )
    await updateOption.mutateAsync({ key: 'UserGroupIcons', value: payload })
  }

  const resetGroupIcons = () => {
    setGroupIcons(initialIcons)
    setVisibleGroups(initialGroups)
    setGroupDraft('')
    form.reset({ group: '' })
  }

  return (
    <SettingsSection title={t('Group Icons')}>
      <Card className='border-border/60 shadow-none'>
        <CardHeader className='pb-3'>
          <CardTitle className='text-base font-semibold'>
            {t('Group Icons')}
          </CardTitle>
          <CardDescription>
            {t('Configure the badge shown next to each group name.')}
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-4'>
          <Form {...form}>
            <form
              className='flex flex-col gap-3 sm:flex-row sm:items-end'
              onSubmit={form.handleSubmit(addGroup)}
            >
              <FormField
                control={form.control}
                name='group'
                render={({ field }) => (
                  <FormItem className='flex-1'>
                    <FormLabel>{t('Group')}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={groupDraft}
                        onChange={(event) => {
                          setGroupDraft(event.target.value)
                          field.onChange(event)
                        }}
                        placeholder='default'
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type='submit' className='sm:mb-0'>
                <Plus className='mr-2 size-4' />
                {t('Add group')}
              </Button>
            </form>
          </Form>

          {visibleGroups.length > 0 ? (
            <div className='overflow-hidden rounded-xl border'>
              <div className='bg-muted/30 text-muted-foreground hidden grid-cols-[minmax(150px,0.8fr)_180px_minmax(260px,1.5fr)_auto] items-center gap-4 border-b px-4 py-3 text-xs font-medium md:grid'>
                <span>{t('Group')}</span>
                <span>{t('Preview')}</span>
                <span>{t('Icon')}</span>
                <span>{t('Actions')}</span>
              </div>
              {visibleGroups.map((group) => {
                const iconValue = groupIcons[group] ?? ''
                const displayName = displayNames[group] || ''
                return (
                  <div
                    key={group}
                    className='grid gap-4 border-b p-4 last:border-b-0 md:grid-cols-[minmax(150px,0.8fr)_180px_minmax(260px,1.5fr)_auto] md:items-center'
                  >
                    <div className='min-w-0'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <Badge variant='secondary'>{group}</Badge>
                        {displayName && displayName !== group ? (
                          <span className='text-muted-foreground text-xs'>
                            {displayName}
                          </span>
                        ) : null}
                      </div>
                      <p className='text-muted-foreground mt-2 text-xs'>
                        {iconValue.trim() ? t('Enabled') : t('Disabled')}
                      </p>
                    </div>

                    <div className='bg-muted/20 rounded-lg border p-3'>
                      <div className='flex h-20 items-center justify-center'>
                        {iconValue.trim() ? (
                          <UserGroupIcon
                            value={iconValue}
                            alt={group}
                            wrapperClassName='inline-flex max-h-16 items-center'
                            imgClassName='block max-h-16 max-w-full object-contain'
                            svgClassName='block max-h-16 max-w-full [&>svg]:block [&>svg]:max-h-16 [&>svg]:max-w-full'
                          />
                        ) : (
                          <span className='text-muted-foreground text-sm font-semibold'>
                            {t('No icon configured')}
                          </span>
                        )}
                      </div>
                    </div>

                    <Textarea
                      aria-label={`${t('Icon')}: ${group}`}
                      value={iconValue}
                      onChange={(event) => {
                        const nextValue = event.target.value
                        setGroupIcons((prev) => ({
                          ...prev,
                          [group]: nextValue,
                        }))
                      }}
                      className='min-h-24 font-mono text-xs leading-6'
                    />

                    <Button
                      tone='danger'
                      type='button'
                      variant='outline'
                      size='sm'
                      className='w-full md:w-auto'
                      onClick={() => removeGroup(group)}
                    >
                      <Trash2 className='mr-2 size-4' />
                      {t('Delete')}
                    </Button>
                  </div>
                )
              })}
            </div>
          ) : (
            <Card className='border-dashed shadow-none'>
              <CardContent className='py-8 text-center'>
                <p className='text-muted-foreground text-sm'>
                  {t('No icon configured')}
                </p>
              </CardContent>
            </Card>
          )}

          <div className='flex flex-wrap items-center justify-end gap-2 pt-2'>
            <Button
              type='button'
              variant='outline'
              onClick={resetGroupIcons}
              disabled={updateOption.isPending || !isDirty}
            >
              {t('Reset')}
            </Button>
            <Button
              type='button'
              onClick={() => void saveGroupIcons()}
              disabled={updateOption.isPending || !isDirty}
            >
              {t('Save settings')}
            </Button>
          </div>
        </CardContent>
      </Card>
    </SettingsSection>
  )
}
