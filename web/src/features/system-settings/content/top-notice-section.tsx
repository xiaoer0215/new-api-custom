import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { Edit, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod'

import { DateTimePicker } from '@/components/datetime-picker'
import { MultiSelect, type Option } from '@/components/multi-select'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import dayjs from '@/lib/dayjs'
import {
  buildTopNoticeRoutePickerSelection,
  DEFAULT_TOP_NOTICE_ROUTES,
  getTopNoticeEndAtPreset,
  normalizeTopNoticeItems,
  normalizeTopNoticeRouteSelection,
  TOP_NOTICE_ALL_ROUTES_VALUE,
  TOP_NOTICE_ROUTE_OPTIONS,
  TOP_NOTICE_TYPES,
  type TopNoticeItem,
  type TopNoticeType,
} from '@/lib/top-notice'

import { updateSystemOption } from '../api'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

type ManagedItem = Omit<TopNoticeItem, 'id'> & {
  id: number
  type: TopNoticeType
  routes: string[]
}
type Props = { enabled: boolean; data: string; rotationSeconds: number }
type FormValues = {
  contentZh: string
  contentEn: string
  type: TopNoticeType
  routes: string[]
  startAt: string
  endAt?: string
}

const topNoticeEndTimePresets = [
  { days: 7, labelKey: '7 days' },
  { days: 30, labelKey: '30 days' },
  { days: 180, labelKey: '180 days' },
  { days: 365, labelKey: '365 days' },
] as const

function getTypeLabelKey(type: TopNoticeType) {
  if (type === 'warning') return 'Warning'
  if (type === 'notice') return 'Attention'
  return 'Tip'
}

function parseItems(raw: string): ManagedItem[] {
  try {
    return normalizeTopNoticeItems(JSON.parse(raw || '[]')).map(
      (item, index) => ({
        id: typeof item.id === 'number' ? item.id : index + 1,
        content: item.content,
        contentZh: item.contentZh || item.content,
        contentEn: item.contentEn || item.content,
        startAt: item.startAt,
        endAt: item.endAt || '',
        type: item.type || 'info',
        routes: item.routes?.length
          ? item.routes
          : [...DEFAULT_TOP_NOTICE_ROUTES],
      })
    )
  } catch {
    return []
  }
}

function typeClass(type: TopNoticeType) {
  if (type === 'warning') {
    return 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-200'
  }
  if (type === 'notice') {
    return 'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900/70 dark:bg-orange-950/30 dark:text-orange-200'
  }
  return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-200'
}

export function TopNoticeSection({ enabled, data, rotationSeconds }: Props) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const updateOption = useUpdateOption()
  const [items, setItems] = useState<ManagedItem[]>(() => parseItems(data))
  const [isEnabled, setIsEnabled] = useState(enabled)
  const [rotation, setRotation] = useState(rotationSeconds || 4)
  const [dirty, setDirty] = useState(false)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ManagedItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ManagedItem | null>(null)
  const routeOptions = useMemo<Option[]>(
    () =>
      TOP_NOTICE_ROUTE_OPTIONS.map((item) => ({
        value: item.value,
        label: t(item.labelKey),
      })),
    [t]
  )
  const routePickerOptions = useMemo<Option[]>(
    () => [
      { value: TOP_NOTICE_ALL_ROUTES_VALUE, label: t('All') },
      ...routeOptions,
    ],
    [routeOptions, t]
  )
  const routeLabels = useMemo(
    () =>
      Object.fromEntries(routeOptions.map((item) => [item.value, item.label])),
    [routeOptions]
  )
  const schema = useMemo(
    () =>
      z
        .object({
          contentZh: z
            .string()
            .trim()
            .min(1, t('Top notice content is required'))
            .max(240, t('Top notice content must be less than 240 characters')),
          contentEn: z
            .string()
            .trim()
            .min(1, t('Top notice content is required'))
            .max(240, t('Top notice content must be less than 240 characters')),
          type: z.enum(['info', 'notice', 'warning']),
          routes: z
            .array(z.string())
            .min(1, t('Please choose at least one page')),
          startAt: z.string().min(1, t('Start time is required')),
          endAt: z.string().optional(),
        })
        .refine(
          (value) =>
            !value.endAt ||
            new Date(value.endAt).getTime() >=
              new Date(value.startAt).getTime(),
          { message: t('End time must be after start time'), path: ['endAt'] }
        ),
    [t]
  )
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      contentZh: '',
      contentEn: '',
      type: 'info',
      routes: [],
      startAt: new Date().toISOString(),
      endAt: '',
    },
  })

  useEffect(() => setItems(parseItems(data)), [data])
  useEffect(() => setIsEnabled(enabled), [enabled])
  useEffect(() => setRotation(rotationSeconds || 4), [rotationSeconds])

  const toggle = async (checked: boolean) => {
    await updateOption.mutateAsync({
      key: 'console_setting.top_notice_enabled',
      value: checked,
    })
    setIsEnabled(checked)
  }

  const add = () => {
    setEditing(null)
    form.reset({
      contentZh: '',
      contentEn: '',
      type: 'info',
      routes: [],
      startAt: new Date().toISOString(),
      endAt: '',
    })
    setOpen(true)
  }

  const edit = (item: ManagedItem) => {
    setEditing(item)
    form.reset({
      contentZh: item.contentZh || item.content,
      contentEn: item.contentEn || item.content,
      type: item.type,
      routes: item.routes,
      startAt: item.startAt,
      endAt: item.endAt || '',
    })
    setOpen(true)
  }

  const submit = (values: FormValues) => {
    const next: ManagedItem = {
      id: editing?.id ?? Math.max(0, ...items.map((item) => item.id)) + 1,
      content: values.contentZh || values.contentEn,
      contentZh: values.contentZh,
      contentEn: values.contentEn,
      type: values.type,
      startAt: values.startAt,
      endAt: values.endAt || '',
      routes: values.routes,
    }
    setItems((current) =>
      editing
        ? current.map((item) => (item.id === editing.id ? next : item))
        : [...current, next]
    )
    setDirty(true)
    setOpen(false)
    toast.success(
      t(
        editing
          ? 'Top notice updated. Save settings to apply.'
          : 'Top notice added. Save settings to apply.'
      )
    )
  }

  const save = async () => {
    if (rotation < 2 || rotation > 30) {
      toast.error(t('Rotation seconds must be between 2 and 30'))
      return
    }
    try {
      const itemsResult = await updateSystemOption({
        key: 'console_setting.top_notice_items',
        value: JSON.stringify(items),
      })
      if (!itemsResult.success) {
        throw new Error(itemsResult.message || t('Failed to save top notices'))
      }
      const rotationResult = await updateSystemOption({
        key: 'console_setting.top_notice_rotation_seconds',
        value: rotation,
      })
      if (!rotationResult.success) {
        throw new Error(
          rotationResult.message || t('Failed to save top notices')
        )
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['system-options'] }),
        queryClient.invalidateQueries({ queryKey: ['status'] }),
      ])
      setDirty(false)
      toast.success(t('Top notices saved successfully'))
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t('Failed to save top notices')
      )
    }
  }

  const confirmDelete = () => {
    if (!deleteTarget) return
    setItems((current) => current.filter((item) => item.id !== deleteTarget.id))
    setDeleteTarget(null)
    setDirty(true)
    toast.success(t('Top notice deleted. Save settings to apply.'))
  }

  const sorted = [...items].sort(
    (a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime()
  )

  return (
    <SettingsSection title={t('Top Notice')}>
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div className='flex flex-wrap gap-2'>
            <Button size='sm' onClick={add}>
              <Plus className='mr-2 size-4' />
              {t('Add Top Notice')}
            </Button>
            <Button
              size='sm'
              variant='secondary'
              disabled={!dirty || updateOption.isPending}
              onClick={save}
            >
              <Save className='mr-2 size-4' />
              {t('Save Settings')}
            </Button>
          </div>
          <div className='flex flex-wrap items-center gap-3 text-sm'>
            <label className='flex items-center gap-2'>
              <span className='text-muted-foreground'>{t('Enabled')}</span>
              <Switch checked={isEnabled} onCheckedChange={toggle} />
            </label>
            <label className='flex items-center gap-2'>
              <span className='text-muted-foreground'>
                {t('Rotation Seconds')}
              </span>
              <Input
                className='h-9 w-24'
                type='number'
                min={2}
                max={30}
                value={rotation}
                onChange={(event) => {
                  setRotation(Number(event.target.value) || 0)
                  setDirty(true)
                }}
              />
            </label>
          </div>
        </div>
        <div className='overflow-x-auto rounded-md border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Content')}</TableHead>
                <TableHead>{t('Type')}</TableHead>
                <TableHead>{t('Display Pages')}</TableHead>
                <TableHead>{t('Time')}</TableHead>
                <TableHead className='w-28'>{t('Actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className='h-20 text-center'>
                    {t('No top notices yet')}
                  </TableCell>
                </TableRow>
              ) : (
                sorted.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className='max-w-xl'>
                      <div className='line-clamp-1'>
                        {item.contentZh || item.content}
                      </div>
                      <div className='text-muted-foreground line-clamp-1 text-xs'>
                        {item.contentEn || item.content}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant='outline' className={typeClass(item.type)}>
                        {t(getTypeLabelKey(item.type))}
                      </Badge>
                    </TableCell>
                    <TableCell className='max-w-sm'>
                      <div className='flex flex-wrap gap-1'>
                        {item.routes.slice(0, 2).map((route) => (
                          <Badge key={route} variant='secondary'>
                            {routeLabels[route] || route}
                          </Badge>
                        ))}
                        {item.routes.length > 2 && (
                          <Badge variant='secondary'>
                            +{item.routes.length - 2}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className='text-sm'>
                      <div>
                        {dayjs(item.startAt).format('YYYY-MM-DD HH:mm:ss')}
                      </div>
                      <div className='text-muted-foreground mt-1'>
                        {item.endAt
                          ? dayjs(item.endAt).format('YYYY-MM-DD HH:mm:ss')
                          : t('Optional')}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className='flex gap-1'>
                        <Button
                          size='icon'
                          variant='ghost'
                          aria-label={t('Edit')}
                          onClick={() => edit(item)}
                        >
                          <Edit className='size-4' />
                        </Button>
                        <Button
                          size='icon'
                          variant='ghost'
                          aria-label={t('Delete')}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 className='size-4' />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='max-h-[90dvh] w-[min(96vw,1040px)] max-w-none overflow-y-auto sm:max-w-none'>
          <DialogHeader>
            <DialogTitle>
              {t(editing ? 'Edit Top Notice' : 'Add Top Notice')}
            </DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form className='space-y-5' onSubmit={form.handleSubmit(submit)}>
              <div className='grid gap-4 md:grid-cols-2'>
                <FormField
                  control={form.control}
                  name='contentZh'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Chinese content')}</FormLabel>
                      <FormControl>
                        <Textarea
                          rows={4}
                          className='min-h-[120px]'
                          placeholder={t('Enter top notice content')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name='contentEn'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('English content')}</FormLabel>
                      <FormControl>
                        <Textarea
                          rows={4}
                          className='min-h-[120px]'
                          placeholder={t('Enter English top notice content')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <div className='grid gap-4 md:grid-cols-2'>
                <FormField
                  control={form.control}
                  name='type'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Type')}</FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger className='h-10'>
                            <SelectValue placeholder={t('Select type')} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {TOP_NOTICE_TYPES.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {t(item.labelKey)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name='routes'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Display Pages')}</FormLabel>
                      <FormControl>
                        <MultiSelect
                          options={routePickerOptions}
                          selected={buildTopNoticeRoutePickerSelection(
                            field.value
                          )}
                          onChange={(selection) =>
                            field.onChange(
                              normalizeTopNoticeRouteSelection(
                                buildTopNoticeRoutePickerSelection(field.value),
                                selection
                              )
                            )
                          }
                          renderSelectedSummary={
                            DEFAULT_TOP_NOTICE_ROUTES.every((route) =>
                              field.value.includes(route)
                            )
                              ? () => <span>{t('All')}</span>
                              : undefined
                          }
                          placeholder={t('Select pages')}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <div className='grid gap-4 md:grid-cols-2'>
                <FormField
                  control={form.control}
                  name='startAt'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Start Time')}</FormLabel>
                      <FormControl>
                        <DateTimePicker
                          value={
                            field.value ? new Date(field.value) : undefined
                          }
                          onChange={(date) =>
                            field.onChange(date?.toISOString() || '')
                          }
                          placeholder={t('Select publish date')}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name='endAt'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('End Time')}</FormLabel>
                      <FormControl>
                        <DateTimePicker
                          value={
                            field.value ? new Date(field.value) : undefined
                          }
                          onChange={(date) =>
                            field.onChange(date?.toISOString() || '')
                          }
                          placeholder={t('Optional')}
                        />
                      </FormControl>
                      <div className='flex flex-wrap gap-1.5'>
                        {topNoticeEndTimePresets.map((preset) => (
                          <Button
                            key={preset.days}
                            type='button'
                            variant='outline'
                            size='sm'
                            className='h-7 px-2 text-xs'
                            onClick={() =>
                              field.onChange(
                                getTopNoticeEndAtPreset(
                                  form.getValues('startAt'),
                                  preset.days
                                )
                              )
                            }
                          >
                            {t(preset.labelKey)}
                          </Button>
                        ))}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <DialogFooter>
                <Button
                  type='button'
                  variant='outline'
                  onClick={() => setOpen(false)}
                >
                  {t('Cancel')}
                </Button>
                <Button type='submit'>{t(editing ? 'Update' : 'Add')}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(value) => {
          if (!value) setDeleteTarget(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('Are you sure?')}</DialogTitle>
          </DialogHeader>
          <p className='text-muted-foreground text-sm'>
            {t('This top notice will be removed.')}
          </p>
          <DialogFooter>
            <Button variant='outline' onClick={() => setDeleteTarget(null)}>
              {t('Cancel')}
            </Button>
            <Button variant='destructive' onClick={confirmDelete}>
              {t('Delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsSection>
  )
}
