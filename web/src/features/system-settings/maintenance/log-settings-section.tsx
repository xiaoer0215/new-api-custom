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
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod'

import { DateTimePicker } from '@/components/datetime-picker'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import dayjs from '@/lib/dayjs'
import { formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import {
  requireServerSuccess,
  createServerError,
} from '@/lib/server-error-message'

import {
  getCurrentLogCleanupTask,
  getSystemTask,
  startLogCleanupTask,
} from '../api'
import {
  SettingsControlGroup,
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'
import type { LogCleanupTask } from '../types'
import { LogCleanupEstimate, LogCleanupSummary } from './log-cleanup-preview'
import {
  getLogCleanupDateDaysAgo,
  getLogCleanupMaxDate,
  isLogCleanupTimestampAllowed,
  LOG_RETENTION_DAYS,
} from './log-retention'
import { useLogCleanupPreview } from './use-log-cleanup-preview'

const logSettingsSchema = z.object({
  LogConsumeEnabled: z.boolean(),
  ErrorLogEnabled: z.boolean(),
  system_task_setting: z.object({ retention_days: z.number().int().min(1) }),
  log_setting: z.object({
    user_export_enabled: z.boolean(),
    max_range_days: z.number().int().min(1).max(36500),
  }),
})

type LogSettingsFormValues = z.infer<typeof logSettingsSchema>

type LogSettingsSectionProps = {
  defaultConsumeEnabled?: boolean
  defaultErrorEnabled?: boolean
  defaultValues?: Partial<{
    LogConsumeEnabled: boolean
    ErrorLogEnabled: boolean
    'log_setting.user_export_enabled': boolean
    'system_task_setting.retention_days': number
    'log_setting.max_range_days': number
  }>
}

type ServerLogInfo = {
  enabled: boolean
  log_dir: string
  file_count: number
  total_size: number
  oldest_time?: string
  newest_time?: string
}

function formatBytes(bytes: number, decimals = 2): string {
  if (!bytes || Number.isNaN(bytes)) return '0 Bytes'
  if (bytes === 0) return '0 Bytes'
  if (bytes < 0) return `-${formatBytes(-bytes, decimals)}`
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(Math.abs(bytes)) / Math.log(k))
  if (i < 0 || i >= sizes.length) return `${bytes} Bytes`
  return `${Number.parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${
    sizes[i]
  }`
}

const quickSelectOptions = [
  { label: '90 days ago', days: 90 },
  { label: '180 days ago', days: 180 },
  { label: '365 days ago', days: 365 },
]

function isActiveLogCleanupTask(task: LogCleanupTask | null) {
  return task?.status === 'pending' || task?.status === 'running'
}

export function LogSettingsSection({
  defaultConsumeEnabled = true,
  defaultErrorEnabled = true,
  defaultValues,
}: LogSettingsSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const consumeEnabled =
    defaultValues?.LogConsumeEnabled ?? defaultConsumeEnabled
  const errorEnabled = defaultValues?.ErrorLogEnabled ?? defaultErrorEnabled
  const exportEnabled =
    defaultValues?.['log_setting.user_export_enabled'] ?? true
  const retentionDays =
    defaultValues?.['system_task_setting.retention_days'] ?? 30
  const maxRangeDays = defaultValues?.['log_setting.max_range_days'] ?? 30
  const form = useForm<LogSettingsFormValues>({
    resolver: zodResolver(logSettingsSchema),
    defaultValues: {
      LogConsumeEnabled: consumeEnabled,
      ErrorLogEnabled: errorEnabled,
      system_task_setting: { retention_days: retentionDays },
      log_setting: {
        user_export_enabled: exportEnabled,
        max_range_days: maxRangeDays,
      },
    },
  })

  const [purgeDate, setPurgeDate] = useState<Date | undefined>(() =>
    getLogCleanupDateDaysAgo(LOG_RETENTION_DAYS)
  )
  const [isStartingLogCleanup, setIsStartingLogCleanup] = useState(false)
  const [logCleanupTask, setLogCleanupTask] = useState<LogCleanupTask | null>(
    null
  )
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)
  const [serverLogCleanupMode, setServerLogCleanupMode] = useState('by_count')
  const [serverLogCleanupValue, setServerLogCleanupValue] = useState(10)
  const [serverLogCleanupLoading, setServerLogCleanupLoading] = useState(false)

  const {
    data: serverLogInfo = null,
    refetch: fetchServerLogInfo,
    error: serverLogError,
  } = useQuery<ServerLogInfo>({
    queryKey: ['settings-server-log-info'],
    queryFn: async () => {
      const res = await api.get('/api/performance/logs')
      requireServerSuccess(res.data)
      return res.data.data
    },
    retry: false,
    gcTime: 0,
  })

  useEffect(() => {
    form.reset({
      LogConsumeEnabled: consumeEnabled,
      ErrorLogEnabled: errorEnabled,
      system_task_setting: { retention_days: retentionDays },
      log_setting: {
        user_export_enabled: exportEnabled,
        max_range_days: maxRangeDays,
      },
    })
  }, [
    consumeEnabled,
    errorEnabled,
    exportEnabled,
    maxRangeDays,
    retentionDays,
    form,
  ])

  useEffect(() => {
    let cancelled = false

    async function fetchCurrentLogCleanupTask() {
      try {
        const res = await getCurrentLogCleanupTask()
        if (!cancelled && res.success && res.data) {
          setLogCleanupTask(res.data)
        }
      } catch {
        /* ignore */
      }
    }

    fetchCurrentLogCleanupTask()

    return () => {
      cancelled = true
    }
  }, [])

  const purgeTimestamp = useMemo(() => {
    if (!purgeDate) return null
    return Math.floor(purgeDate.getTime() / 1000)
  }, [purgeDate])
  const preview = useLogCleanupPreview(showConfirmDialog, purgeTimestamp)
  const maxDateTime = getLogCleanupMaxDate()
  const canCleanLogs =
    purgeTimestamp !== null && isLogCleanupTimestampAllowed(purgeTimestamp)

  const formattedPurgeDate = useMemo(() => {
    if (!purgeDate) return ''
    return formatTimestampToDate(purgeDate.getTime(), 'milliseconds')
  }, [purgeDate])

  const logCleanupActive = isActiveLogCleanupTask(logCleanupTask)
  const logCleanupState = logCleanupTask?.state
  const logCleanupProgress = Math.min(
    100,
    Math.max(0, logCleanupState?.progress ?? 0)
  )
  const logCleanupProcessed = logCleanupState?.processed ?? 0
  const logCleanupTotal = logCleanupState?.total ?? 0
  const logCleanupTaskId = logCleanupTask?.task_id

  useEffect(() => {
    if (!logCleanupTaskId || !logCleanupActive) return

    let cancelled = false
    const interval = window.setInterval(async () => {
      try {
        const res = await getSystemTask(logCleanupTaskId)
        if (cancelled || !res.success || !res.data) return

        setLogCleanupTask(res.data)
        if (!isActiveLogCleanupTask(res.data)) {
          if (res.data.status === 'succeeded') {
            const count =
              res.data.result?.deleted_count ?? res.data.state?.processed ?? 0
            toast.success(
              count > 0
                ? t('{{count}} log entries removed.', { count })
                : t('No log entries matched the selected time.')
            )
          } else if (res.data.status === 'failed') {
            handleServerError(res.data, t('Failed to clean logs'))
          }
        }
      } catch {
        /* keep polling */
      }
    }, 1000)

    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [logCleanupActive, logCleanupTaskId, t])

  const onSubmit = async (values: LogSettingsFormValues) => {
    const updates = []
    for (const [key, value, previous] of [
      [
        'log_setting.user_export_enabled',
        values.log_setting.user_export_enabled,
        exportEnabled,
      ],
      [
        'log_setting.max_range_days',
        values.log_setting.max_range_days,
        maxRangeDays,
      ],
      [
        'system_task_setting.retention_days',
        values.system_task_setting.retention_days,
        retentionDays,
      ],
    ] as const) {
      if (value !== previous) {
        updates.push(updateOption.mutateAsync({ key, value }))
      }
    }
    if (values.LogConsumeEnabled !== consumeEnabled) {
      updates.push(
        updateOption.mutateAsync({
          key: 'LogConsumeEnabled',
          value: values.LogConsumeEnabled,
        })
      )
    }
    if (values.ErrorLogEnabled !== errorEnabled) {
      updates.push(
        updateOption.mutateAsync({
          key: 'ErrorLogEnabled',
          value: values.ErrorLogEnabled,
        })
      )
    }
    if (updates.length === 0) return
    await Promise.all(updates)
  }

  const handleRequestCleanLogs = () => {
    if (!purgeTimestamp) {
      toast.error(t('Select a timestamp before clearing logs.'))
      return
    }
    if (!canCleanLogs) {
      toast.error(t('Only logs older than 90 days can be deleted.'))
      return
    }

    setShowConfirmDialog(true)
  }

  const handleCleanLogs = async () => {
    if (!purgeTimestamp) {
      toast.error(t('Select a timestamp before clearing logs.'))
      return
    }
    if (!canCleanLogs) {
      toast.error(t('Only logs older than 90 days can be deleted.'))
      return
    }

    if (!preview.data?.expected_rows || preview.isFetching || preview.isError) {
      return
    }
    setIsStartingLogCleanup(true)
    try {
      const res = await startLogCleanupTask(purgeTimestamp, preview.data)
      if (!res.success) {
        throw createServerError(res, t('Failed to clean logs'))
      }
      if (!res.data) {
        throw new Error(t('Failed to clean logs'))
      }
      setLogCleanupTask(res.data)
      setShowConfirmDialog(false)
      toast.success(t('Log cleanup task started.'))
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('Failed to clean logs')
      handleServerError(error, message)
    } finally {
      setIsStartingLogCleanup(false)
    }
  }

  const cleanupServerLogFiles = async () => {
    if (
      !serverLogCleanupValue ||
      Number.isNaN(serverLogCleanupValue) ||
      serverLogCleanupValue < 1
    ) {
      toast.error(t('Please enter a valid number'))
      return
    }
    if (
      serverLogCleanupMode === 'by_days' &&
      serverLogCleanupValue < LOG_RETENTION_DAYS
    ) {
      toast.error(t('Only logs older than 90 days can be deleted.'))
      return
    }

    setServerLogCleanupLoading(true)
    try {
      const res = await api.delete(
        `/api/performance/logs?mode=${serverLogCleanupMode}&value=${serverLogCleanupValue}`
      )
      if (res.data.success) {
        const { deleted_count, freed_bytes } = res.data.data
        toast.success(
          t('Cleaned up {{count}} log files, freed {{size}}', {
            count: deleted_count,
            size: formatBytes(freed_bytes),
          })
        )
      } else {
        handleServerError(res.data, t('Cleanup failed'))
      }
      fetchServerLogInfo()
    } catch (error) {
      handleServerError(error, t('Cleanup failed'))
    } finally {
      setServerLogCleanupLoading(false)
    }
  }

  return (
    <SettingsSection title={t('Log Maintenance')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
            saveLabel='Save log settings'
          />
          <SettingsControlGroup
            className='space-y-3'
            role='group'
            aria-label={t('Log recording')}
          >
            <h4 className='text-sm font-medium'>{t('Log recording')}</h4>
            <FormField
              control={form.control}
              name='LogConsumeEnabled'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Record quota usage')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Track per-request consumption to power usage analytics. Keeping this on increases database writes.'
                      )}
                    </FormDescription>
                  </SettingsSwitchContent>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                  <FormMessage />
                </SettingsSwitchItem>
              )}
            />
            <FormField
              control={form.control}
              name='ErrorLogEnabled'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Record request error logs')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Save failed upstream requests as error logs for troubleshooting and channel monitoring. Keeping this on increases database writes.'
                      )}
                    </FormDescription>
                  </SettingsSwitchContent>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                  <FormMessage />
                </SettingsSwitchItem>
              )}
            />
          </SettingsControlGroup>
          <SettingsControlGroup
            className='space-y-3'
            role='group'
            aria-label={t('Log search and export')}
          >
            <h4 className='text-sm font-medium'>
              {t('Log search and export')}
            </h4>
            <FormField
              control={form.control}
              name='log_setting.user_export_enabled'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Allow users to export logs')}</FormLabel>
                  </SettingsSwitchContent>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                  <FormMessage />
                </SettingsSwitchItem>
              )}
            />
            <FormField
              control={form.control}
              name='log_setting.max_range_days'
              render={({ field }) => (
                <div className='space-y-2'>
                  <FormLabel htmlFor='log-max-range-days'>
                    {t('Longest log time range (days)')}
                  </FormLabel>
                  <FormControl>
                    <Input
                      id='log-max-range-days'
                      type='number'
                      min={1}
                      max={36500}
                      {...field}
                      onChange={(event) =>
                        field.onChange(event.target.valueAsNumber)
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </div>
              )}
            />
          </SettingsControlGroup>
          <SettingsControlGroup
            className='space-y-3'
            role='group'
            aria-label={t('System task records')}
          >
            <h4 className='text-sm font-medium'>{t('System task records')}</h4>
            <FormField
              control={form.control}
              name='system_task_setting.retention_days'
              render={({ field }) => (
                <div className='space-y-2'>
                  <FormLabel htmlFor='task-retention-days'>
                    {t('Keep finished tasks for (days)')}
                  </FormLabel>
                  <FormControl>
                    <Input
                      id='task-retention-days'
                      type='number'
                      min={1}
                      {...field}
                      onChange={(event) =>
                        field.onChange(event.target.valueAsNumber)
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </div>
              )}
            />
          </SettingsControlGroup>

          <SettingsControlGroup
            className='space-y-3'
            role='group'
            aria-label={t('Clean history logs')}
          >
            <div>
              <h4 className='text-sm font-medium'>{t('Clean history logs')}</h4>
              <p className='text-muted-foreground text-sm'>
                {t(
                  'Remove all log entries created before the selected timestamp.'
                )}
              </p>
              <p className='text-muted-foreground mt-1 text-xs'>
                {t('Only logs older than 90 days can be deleted.')}
              </p>
            </div>
            <DateTimePicker
              value={purgeDate}
              onChange={setPurgeDate}
              maxDateTime={maxDateTime}
            />
            <div className='flex flex-wrap gap-3'>
              {quickSelectOptions.map((option) => (
                <Button
                  key={option.label}
                  type='button'
                  variant='outline'
                  onClick={() =>
                    setPurgeDate(getLogCleanupDateDaysAgo(option.days))
                  }
                >
                  {t(option.label)}
                </Button>
              ))}
              <Button
                type='button'
                variant='destructive'
                onClick={handleRequestCleanLogs}
                disabled={
                  isStartingLogCleanup || logCleanupActive || !canCleanLogs
                }
              >
                {isStartingLogCleanup || logCleanupActive
                  ? t('Cleaning...')
                  : t('Clean logs')}
              </Button>
            </div>
            {logCleanupTask && (
              <div className='rounded-md border p-3'>
                <div className='mb-2 flex items-center justify-between gap-3 text-sm'>
                  <span className='font-medium'>
                    {t('Log cleanup progress')}
                  </span>
                  <span className='text-muted-foreground tabular-nums'>
                    {logCleanupProgress}%
                  </span>
                </div>
                <Progress value={logCleanupProgress} />
                <div className='text-muted-foreground mt-2 text-xs'>
                  {t('{{processed}} of {{total}} log entries processed.', {
                    processed: logCleanupProcessed,
                    total: logCleanupTotal,
                  })}
                </div>
                <LogCleanupSummary task={logCleanupTask} />
                {logCleanupTask.status === 'failed' && logCleanupTask.error && (
                  <div className='text-destructive mt-2 text-xs'>
                    {logCleanupTask.error}
                  </div>
                )}
              </div>
            )}
          </SettingsControlGroup>
        </SettingsForm>
      </Form>

      <Separator />

      <div
        className='space-y-4'
        role='group'
        aria-label={t('Server Log Management')}
      >
        <div>
          <h4 className='font-medium'>{t('Server Log Management')}</h4>
          <p className='text-muted-foreground mt-1 text-xs'>
            {t(
              'Manage server log files. Log files accumulate over time; regular cleanup is recommended to free disk space.'
            )}
          </p>
        </div>

        {serverLogError && (
          <p role='alert' className='text-destructive text-sm'>
            {serverLogError.message || t('Loading failed')}
          </p>
        )}
        {serverLogInfo !== null &&
          (serverLogInfo.enabled ? (
            <div className='space-y-4'>
              <div className='rounded-lg border p-4'>
                <div className='grid grid-cols-2 gap-2 text-sm md:grid-cols-4'>
                  <div>
                    <span className='text-muted-foreground'>
                      {t('Log Directory')}:
                    </span>{' '}
                    <span className='font-mono text-xs'>
                      {serverLogInfo.log_dir}
                    </span>
                  </div>
                  <div>
                    <span className='text-muted-foreground'>
                      {t('Log File Count')}:
                    </span>{' '}
                    {serverLogInfo.file_count}
                  </div>
                  <div>
                    <span className='text-muted-foreground'>
                      {t('Total Log Size')}:
                    </span>{' '}
                    {formatBytes(serverLogInfo.total_size)}
                  </div>
                  {serverLogInfo.oldest_time && serverLogInfo.newest_time && (
                    <div>
                      <span className='text-muted-foreground'>
                        {t('Date Range')}:
                      </span>{' '}
                      {dayjs(serverLogInfo.oldest_time).format('YYYY-MM-DD')} ~{' '}
                      {dayjs(serverLogInfo.newest_time).format('YYYY-MM-DD')}
                    </div>
                  )}
                </div>
              </div>

              <div className='flex flex-wrap items-end gap-3'>
                <div className='grid gap-1.5'>
                  <Label className='text-xs'>{t('Cleanup Mode')}</Label>
                  <Select
                    items={[
                      { value: 'by_count', label: t('Retain last N files') },
                      { value: 'by_days', label: t('Retain last N days') },
                    ]}
                    value={serverLogCleanupMode}
                    onValueChange={(value) => {
                      if (value === null) return
                      setServerLogCleanupMode(value)
                      if (
                        value === 'by_days' &&
                        serverLogCleanupValue < LOG_RETENTION_DAYS
                      ) {
                        setServerLogCleanupValue(LOG_RETENTION_DAYS)
                      }
                    }}
                  >
                    <SelectTrigger className='w-[160px]'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        <SelectItem value='by_count'>
                          {t('Retain last N files')}
                        </SelectItem>
                        <SelectItem value='by_days'>
                          {t('Retain last N days')}
                        </SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
                <div className='grid gap-1.5'>
                  <Label className='text-xs'>
                    {serverLogCleanupMode === 'by_count'
                      ? t('Files to Retain')
                      : t('Days to Retain')}
                  </Label>
                  <Input
                    type='number'
                    min={
                      serverLogCleanupMode === 'by_days'
                        ? LOG_RETENTION_DAYS
                        : 1
                    }
                    max={serverLogCleanupMode === 'by_count' ? 1000 : 3650}
                    value={serverLogCleanupValue}
                    onChange={(event) =>
                      setServerLogCleanupValue(Number(event.target.value))
                    }
                    className='w-[120px]'
                  />
                </div>
                <AlertDialog>
                  <AlertDialogTrigger
                    render={
                      <Button
                        type='button'
                        variant='destructive'
                        size='sm'
                        disabled={serverLogCleanupLoading}
                      />
                    }
                  >
                    {serverLogCleanupLoading
                      ? t('Cleaning...')
                      : t('Clean Up Log Files')}
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        {t('Confirm log file cleanup?')}
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        {serverLogCleanupMode === 'by_count'
                          ? t(
                              'Only the last {{value}} log files will be retained; the rest will be deleted.',
                              {
                                value: serverLogCleanupValue,
                              }
                            )
                          : t(
                              'Log files older than {{value}} days will be deleted.',
                              {
                                value: serverLogCleanupValue,
                              }
                            )}{' '}
                        {t('Only logs older than 90 days can be deleted.')}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
                      <AlertDialogAction
                        variant='destructive'
                        onClick={cleanupServerLogFiles}
                      >
                        {t('Confirm Cleanup')}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          ) : (
            <Alert>
              <AlertDescription>
                {t(
                  'Server logging is not enabled (log directory not configured)'
                )}
              </AlertDescription>
            </Alert>
          ))}
      </div>

      <AlertDialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Confirm log cleanup')}</AlertDialogTitle>
            <AlertDialogDescription>
              {formattedPurgeDate
                ? t(
                    'This will permanently remove all log entries created before {{date}}.',
                    { date: formattedPurgeDate }
                  )
                : t(
                    'This will permanently remove log entries before the selected timestamp.'
                  )}{' '}
              {t('Only logs older than 90 days can be deleted.')}{' '}
              {t('This action cannot be undone.')}
            </AlertDialogDescription>
            <LogCleanupEstimate query={preview} date={formattedPurgeDate} />
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isStartingLogCleanup}>
              {t('Cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              onClick={handleCleanLogs}
              disabled={
                isStartingLogCleanup ||
                !canCleanLogs ||
                preview.isFetching ||
                preview.isError ||
                !preview.data?.expected_rows
              }
            >
              {isStartingLogCleanup ? t('Cleaning...') : t('Delete logs')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  )
}
