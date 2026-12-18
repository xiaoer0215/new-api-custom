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
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  Copy,
  KeyRound,
  ShieldCheck,
  LockKeyhole,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm, type SubmitErrorHandler } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { MultiSelect } from '@/components/multi-select'
import { PasswordInput } from '@/components/password-input'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { getUserProfile } from '@/features/profile/api'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useStatus } from '@/hooks/use-status'
import { localizedNavigationHref } from '@/i18n/language-routing'
import { getUserGroups, getUserModels } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import {
  createApiKey,
  updateApiKey,
  getApiKey,
  getTokenAutoGroups,
  getGroupAvailability24h,
  createAutoAvailability,
  normalizeGroupAvailability,
  requirePasswordReveal,
} from '../api'
import { ERROR_MESSAGES, SUCCESS_MESSAGES } from '../constants'
import {
  getApiKeyFormSchema,
  type ApiKeyFormValues,
  getApiKeyFormDefaultValues,
  transformFormDataToPayload,
  transformApiKeyToFormDefaults,
} from '../lib'
import { apiKeyGroupOption } from '../lib/group-option'
import type { ApiKey } from '../types'
import {
  ApiKeyGroupCombobox,
  type ApiKeyGroupOption,
} from './api-key-group-combobox'
import { useApiKeys } from './api-keys-provider'
import { AutoGroupOrderEditor } from './auto-group-order-editor'
import { KeyIPWhitelist } from './key-ip-whitelist'
import { KeyLimitsFields } from './key-limits-fields'

type ApiKeyMutateDrawerProps = {
  onCreated?: (
    secret: string,
    importToCcs: boolean,
    token: Pick<ApiKey, 'id' | 'name'>
  ) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  currentRow?: ApiKey
}

export function ApiKeysMutateDrawer({
  onCreated,
  open,
  onOpenChange,
  currentRow,
}: ApiKeyMutateDrawerProps) {
  const { t, i18n } = useTranslation()
  const isUpdate = !!currentRow
  const [createdKeys, setCreatedKeys] = useState<
    Array<{
      id: number
      name: string
      key: string
      key_reveal_window_seconds: number
      hasIPRestriction: boolean
    }>
  >([])
  const [createdDialogOpen, setCreatedDialogOpen] = useState(false)
  const userId = useAuthStore((state) => state.auth.user?.id)
  const { data: hasPassword } = useQuery({
    queryKey: ['api-key-reveal-has-password', userId],
    queryFn: async () =>
      requireServerSuccess(await getUserProfile()).data?.has_password === true,
    enabled: !isUpdate && (open || createdDialogOpen),
    retry: false,
  })
  const [passwordRevealRequested, setPasswordRevealEnabled] = useState(true)
  const passwordRevealEnabled = hasPassword === true && passwordRevealRequested
  const [passwordRevealConfigured, setPasswordRevealConfigured] =
    useState(false)
  const [loginPassword, setLoginPassword] = useState('')
  const [creationNotice, setCreationNotice] = useState<{
    id: number
    name: string
    keyRevealPolicy: 'once' | 'password'
    expiresAt: number | null
  } | null>(null)
  const [noticeNow, setNoticeNow] = useState(Date.now())
  const currentRowId = currentRow?.id
  const {
    triggerRefresh,
    resolveRealKey,
    setCurrentRow,
    setResolvedKey,
    setOpen,
  } = useApiKeys()
  const { status, loading: statusLoading } = useStatus()
  const isMobile = useMediaQuery('(max-width: 640px)')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [enabledOnCreate, setEnabledOnCreate] = useState(true)
  const [initializedTarget, setInitializedTarget] = useState<string | null>(
    null
  )
  const defaultUseAutoGroup = status?.default_use_auto_group === true

  const enablePasswordRevealForCreatedKeys = async () => {
    if (!passwordRevealEnabled || passwordRevealConfigured) return true
    if (!loginPassword.trim()) return false

    for (const item of createdKeys) {
      const result = await requirePasswordReveal(item.id, loginPassword)
      if (!result.success) {
        handleServerError(result, t('Unable to enable protected key retrieval'))
        return false
      }
    }

    setPasswordRevealConfigured(true)
    return true
  }

  const dismissCreatedKeyDialog = () => {
    const latestKey = createdKeys.at(-1)
    if (latestKey) {
      setCreationNotice({
        id: latestKey.id,
        name: latestKey.name,
        keyRevealPolicy: passwordRevealConfigured ? 'password' : 'once',
        expiresAt: Date.now() + latestKey.key_reveal_window_seconds * 1000,
      })
    }
    setCreatedDialogOpen(false)
    setCreatedKeys([])
    setLoginPassword('')
  }

  useEffect(() => {
    if (!creationNotice?.expiresAt) return
    const interval = window.setInterval(() => setNoticeNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [creationNotice?.expiresAt])

  // Fetch groups
  const {
    data: groupsData,
    isFetched: groupsFetched,
    isFetching: groupsFetching,
  } = useQuery({
    queryKey: ['user-groups'],
    queryFn: async () => requireServerSuccess(await getUserGroups()),
    enabled: open,
    staleTime: 0,
  })

  const {
    data: apiKeyData,
    isFetched: apiKeyFetched,
    isFetching: apiKeyFetching,
  } = useQuery({
    queryKey: ['api-key', currentRowId],
    queryFn: async () =>
      requireServerSuccess(await getApiKey(currentRowId ?? 0)),
    enabled: open && isUpdate && currentRowId !== undefined,
    staleTime: 0,
  })

  const {
    data: autoGroupsData,
    isFetched: autoGroupsFetched,
    isFetching: autoGroupsFetching,
  } = useQuery({
    queryKey: ['token-auto-groups'],
    queryFn: async () => requireServerSuccess(await getTokenAutoGroups()),
    enabled: open,
    staleTime: 0,
  })

  const { data: groupAvailabilityData } = useQuery({
    queryKey: ['api-key-group-availability', '24h'],
    queryFn: getGroupAvailability24h,
    enabled: open,
    staleTime: 60_000,
    retry: false,
  })

  const availabilityByGroup = useMemo(() => {
    const stats = groupAvailabilityData?.success
      ? (groupAvailabilityData.data ?? [])
      : []
    const normalized = stats.flatMap((stat) => {
      const availability = normalizeGroupAvailability(stat)
      return availability ? [{ stat, availability }] : []
    })
    const result = new Map(
      normalized.map(({ stat, availability }) => [
        stat.group,
        {
          rate: availability.rate,
          buckets: availability.buckets.map(({ index, status, hasData }) => ({
            index,
            status,
            hasData,
          })),
        },
      ])
    )
    result.set('auto', createAutoAvailability(stats))
    return result
  }, [groupAvailabilityData])

  const groups = useMemo<ApiKeyGroupOption[]>(
    () =>
      Object.entries(groupsData?.data || {}).map(([key, info]) => ({
        ...apiKeyGroupOption(key, info, i18n.language),
        availability: availabilityByGroup.get(key),
      })),
    [availabilityByGroup, groupsData, i18n.language]
  )
  const backendHasAuto = groups.some((g) => g.value === 'auto')
  const availableAutoGroupNames = useMemo(
    () => groups.filter((group) => group.value !== 'auto').map((g) => g.value),
    [groups]
  )
  const globalAutoGroupOptions = useMemo(() => {
    const options = new Map(groups.map((option) => [option.value, option]))
    return (autoGroupsData?.data?.groups ?? []).flatMap((name) => {
      const option = options.get(name)
      return option && name !== 'auto' ? [option] : []
    })
  }, [autoGroupsData, groups])
  const maxAutoGroups =
    Number.isInteger(autoGroupsData?.data?.max_count) &&
    Number(autoGroupsData?.data?.max_count) > 0
      ? Number(autoGroupsData?.data?.max_count)
      : 5
  const schema = useMemo(
    () => getApiKeyFormSchema(t, maxAutoGroups),
    [t, maxAutoGroups]
  )

  const form = useForm<ApiKeyFormValues>({
    resolver: zodResolver(schema),
    defaultValues: getApiKeyFormDefaultValues(defaultUseAutoGroup),
  })

  // Load existing data when updating
  useEffect(() => {
    if (!open) {
      setEnabledOnCreate(true)
      form.reset(
        getApiKeyFormDefaultValues(defaultUseAutoGroup && backendHasAuto)
      )
      setInitializedTarget(null)
      return
    }
    if (
      !groupsFetched ||
      groupsFetching ||
      !autoGroupsFetched ||
      autoGroupsFetching
    ) {
      return
    }
    if (isUpdate && (!apiKeyFetched || apiKeyFetching)) return
    if (!isUpdate && statusLoading) return

    const target = isUpdate && currentRow ? `update:${currentRow.id}` : 'create'
    if (initializedTarget === target) return
    if (isUpdate && currentRow) {
      if (apiKeyData?.success && apiKeyData.data) {
        form.reset(
          transformApiKeyToFormDefaults(
            apiKeyData.data,
            availableAutoGroupNames,
            maxAutoGroups
          )
        )
        setInitializedTarget(target)
      }
    } else {
      form.reset(
        getApiKeyFormDefaultValues(defaultUseAutoGroup && backendHasAuto)
      )
      setInitializedTarget(target)
    }
  }, [
    open,
    isUpdate,
    currentRow,
    form,
    defaultUseAutoGroup,
    statusLoading,
    backendHasAuto,
    groupsFetched,
    groupsFetching,
    autoGroupsFetched,
    autoGroupsFetching,
    apiKeyData,
    apiKeyFetched,
    apiKeyFetching,
    availableAutoGroupNames,
    maxAutoGroups,
    initializedTarget,
  ])

  const formTarget =
    isUpdate && currentRow ? `update:${currentRow.id}` : 'create'
  const isFormInitialized = initializedTarget === formTarget
  const selectedGroup = form.watch('group')
  const autoGroupsMode = form.watch('auto_groups_mode')
  const limitModels = form.watch('model_limits_enabled')
  const groupModels = groups.find(
    (group) => group.value === selectedGroup
  )?.models
  const { data: modelResponse } = useQuery({
    queryKey: ['user-models', userId, selectedGroup || ''],
    queryFn: async () =>
      requireServerSuccess(await getUserModels(selectedGroup || undefined)),
    enabled: open && isFormInitialized && limitModels && !groupModels?.length,
    staleTime: 60_000,
  })
  const models = groupModels?.length ? groupModels : (modelResponse?.data ?? [])

  // Correct group after groups load: if the form value is not in available groups, fall back
  useEffect(() => {
    if (groups.length === 0) return
    const currentGroup = selectedGroup
    if (currentGroup && !groups.some((g) => g.value === currentGroup)) {
      const fallback =
        groups.find((g) => g.value === 'default')?.value ??
        groups[0]?.value ??
        ''
      form.setValue('group', fallback)
      if (currentGroup === 'auto') {
        form.setValue('auto_groups', [])
        form.setValue('auto_groups_mode', 'inherit')
        form.setValue('cross_group_retry', false)
      }
    }
  }, [groups, form, selectedGroup])

  const onSubmit = async (data: ApiKeyFormValues) => {
    setIsSubmitting(true)
    try {
      const basePayload = transformFormDataToPayload(data)

      if (isUpdate && currentRow) {
        const result = await updateApiKey({
          ...basePayload,
          id: currentRow.id,
        })
        if (result.success) {
          toast.success(t(SUCCESS_MESSAGES.API_KEY_UPDATED))
          onOpenChange(false)
          triggerRefresh()
        } else {
          handleServerError(result, t(ERROR_MESSAGES.UPDATE_FAILED))
        }
      } else {
        // Create mode - handle batch creation
        const count = data.tokenCount || 1
        let successCount = 0
        const secrets: typeof createdKeys = []

        for (let i = 0; i < count; i++) {
          const name =
            i === 0 && data.name
              ? data.name
              : `${data.name || 'default'}-${Math.random().toString(36).slice(2, 8)}`
          const result = await createApiKey({
            ...basePayload,
            name,
            key_reveal_policy: 'once',
            status: enabledOnCreate ? 1 : 2,
          })
          if (result.success) {
            successCount++
            if (result.data?.key) {
              secrets.push({
                id: result.data.id,
                name,
                key: `sk-${result.data.key}`,
                hasIPRestriction: Boolean(basePayload.allow_ips?.trim()),
                key_reveal_window_seconds:
                  result.data.key_reveal_window_seconds ?? 600,
              })
            }
          } else {
            handleServerError(result, t(ERROR_MESSAGES.CREATE_FAILED))
            break
          }
        }

        if (successCount > 0) {
          toast.success(
            t('Successfully created {{count}} API Key(s)', {
              count: successCount,
            })
          )
          onOpenChange(false)
          triggerRefresh()
          setCreatedKeys(secrets)
          if (secrets.length === 1) {
            onCreated?.(secrets[0].key, false, secrets[0])
          }
          setPasswordRevealEnabled(true)
          setPasswordRevealConfigured(false)
          setLoginPassword('')
          setCreatedDialogOpen(secrets.length > 0)
        }
      }
    } catch (error) {
      handleServerError(error, t(ERROR_MESSAGES.UNEXPECTED))
    } finally {
      setIsSubmitting(false)
    }
  }

  const onInvalid: SubmitErrorHandler<ApiKeyFormValues> = () => {
    toast.error(t('Please fix the highlighted fields before saving'))
  }

  let creationNoticeDescription = ''
  if (creationNotice?.expiresAt && creationNotice.expiresAt > noticeNow) {
    const remainingMs = creationNotice.expiresAt - noticeNow
    const remainingTime = `${Math.floor(remainingMs / 60000)}:${String(
      Math.floor((remainingMs % 60000) / 1000)
    ).padStart(2, '0')}`
    creationNoticeDescription = t('Re-copy available for {{time}}', {
      time: remainingTime,
    })
  } else if (creationNotice?.keyRevealPolicy === 'password') {
    creationNoticeDescription = t(
      'The key can be copied without verification during the reveal window. After it expires, verify your login password to retrieve it. If no login password is set, generate a new key.'
    )
  } else if (creationNotice) {
    creationNoticeDescription = t('The re-copy window has expired.')
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className='flex max-h-[min(92dvh,900px)] flex-col gap-0 overflow-hidden rounded-lg p-0 sm:max-w-[min(868px,calc(100vw-2rem))] [&>[data-slot=dialog-close]]:end-4 [&>[data-slot=dialog-close]]:top-3'>
          <DialogHeader className='shrink-0 border-b px-5 py-4 pe-12'>
            <DialogTitle className='text-[17px] leading-6 font-semibold'>
              {isUpdate ? t('Update API Key') : t('New API key')}
            </DialogTitle>
            <DialogDescription className='sr-only'>
              {isUpdate
                ? t('Update the API key by providing necessary info.')
                : t('Add a new API key by providing necessary info.')}
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              id='api-key-form'
              onSubmit={form.handleSubmit(onSubmit, onInvalid)}
              aria-busy={!isFormInitialized}
              inert={!isFormInitialized || isSubmitting ? true : undefined}
              className='grid min-h-0 min-w-0 grid-cols-1 divide-y overflow-y-auto overscroll-contain md:grid-cols-2 md:divide-x md:divide-y-0 [&_[data-slot=form-label]]:text-[13px] sm:[&_input]:text-[13px]'
            >
              <section className='flex min-w-0 flex-col gap-5 p-5 sm:p-6'>
                <h3 className='flex items-center gap-2 font-semibold'>
                  <KeyRound aria-hidden className='text-primary size-4.5' />
                  {t('Key settings')}
                </h3>
                <div
                  data-key-settings-fields
                  className='grid min-w-0 grid-cols-1 items-start gap-3'
                >
                  <FormField
                    control={form.control}
                    name='name'
                    render={({ field }) => (
                      <FormItem className='min-w-0'>
                        <FormLabel className="after:text-destructive after:content-['*']">
                          {t('Key name')}
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            className='h-9'
                            autoComplete='off'
                            aria-required='true'
                            placeholder={t('e.g. Development')}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='group'
                    render={({ field }) => (
                      <FormItem className='min-w-0 [&_button[role=combobox]]:h-9 [&_button[role=combobox]]:min-h-9 [&_button[role=combobox]]:px-2'>
                        <FormLabel required>
                          {i18n.language?.startsWith('zh')
                            ? t('Key group')
                            : t('Group')}
                        </FormLabel>
                        <FormControl>
                          <ApiKeyGroupCombobox
                            options={groups}
                            value={field.value}
                            onValueChange={(group) => {
                              field.onChange(group)
                              if (group === 'auto') {
                                form.setValue('cross_group_retry', true, {
                                  shouldDirty: true,
                                })
                                return
                              }
                              form.setValue('cross_group_retry', false, {
                                shouldDirty: true,
                              })
                            }}
                            placeholder={t('Select a group')}
                            selectionMode='dialog'
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                {selectedGroup === 'auto' && (
                  <FormField
                    control={form.control}
                    name='auto_groups'
                    render={({ field }) => (
                      <FormItem>
                        <details
                          className='group/order rounded-md border px-3 py-2'
                          open={
                            !!form.formState.errors.auto_groups || undefined
                          }
                        >
                          <summary className='flex cursor-pointer list-none items-center gap-3 text-[13px]'>
                            <span className='shrink-0 font-medium'>
                              {t('Auto group order')}
                            </span>
                            <span className='text-muted-foreground ms-auto truncate text-xs'>
                              {autoGroupsMode === 'inherit'
                                ? t('Global default')
                                : field.value.join(' → ')}
                            </span>
                            <ChevronDown
                              aria-hidden
                              className='text-muted-foreground size-4 shrink-0 group-open/order:rotate-180'
                            />
                          </summary>
                          <div className='mt-3 grid gap-3'>
                            <FormDescription>
                              {t(
                                'When a token uses the auto group, the system tries groups from top to bottom until it finds an available group.'
                              )}
                            </FormDescription>
                            <FormControl>
                              <AutoGroupOrderEditor
                                value={field.value}
                                mode={autoGroupsMode}
                                options={groups}
                                globalOptions={globalAutoGroupOptions}
                                maxCount={maxAutoGroups}
                                onChange={({ groups, mode }) => {
                                  form.setValue('auto_groups_mode', mode, {
                                    shouldDirty: true,
                                  })
                                  form.setValue('auto_groups', groups, {
                                    shouldDirty: true,
                                    shouldValidate: true,
                                  })
                                }}
                              />
                            </FormControl>
                            <FormMessage />
                          </div>
                        </details>
                      </FormItem>
                    )}
                  />
                )}

                {isFormInitialized && (
                  <KeyLimitsFields key={formTarget} isUpdate={isUpdate} />
                )}
                {!isUpdate && (
                  <div className='mt-auto flex min-h-[60px] items-center justify-between gap-3 border-t pt-4'>
                    <div className='grid gap-1'>
                      <label
                        htmlFor='enable-new-key'
                        className='cursor-pointer text-[13px] font-medium'
                      >
                        {t('Enable immediately after creation')}
                      </label>
                      <p className='text-muted-foreground text-xs'>
                        {t('Disabled keys cannot call models.')}
                      </p>
                    </div>
                    <Switch
                      id='enable-new-key'
                      aria-label={t('Enable immediately after creation')}
                      checked={enabledOnCreate}
                      onCheckedChange={setEnabledOnCreate}
                    />
                  </div>
                )}
              </section>
              <section className='flex min-w-0 flex-col gap-5 p-5 sm:p-6'>
                <h3 className='flex items-center gap-2 font-semibold'>
                  <ShieldCheck aria-hidden className='text-primary size-4.5' />
                  {t('Access permissions')}
                </h3>
                <div className='grid min-w-0 gap-3'>
                  <FormField
                    control={form.control}
                    name='model_limits_enabled'
                    render={({ field }) => (
                      <FormItem className='flex items-center justify-between gap-3'>
                        <div className='grid gap-1'>
                          <FormLabel>{t('Model Limits')}</FormLabel>
                          <FormDescription className='text-xs'>
                            {field.value
                              ? t('Please select at least one model')
                              : t(
                                  'All models in the group are available by default.'
                                )}
                          </FormDescription>
                        </div>
                        <FormControl>
                          <Switch
                            checked={field.value}
                            onCheckedChange={(value) => {
                              field.onChange(value)
                              if (!value) form.clearErrors('model_limits')
                            }}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  {limitModels && (
                    <FormField
                      control={form.control}
                      name='model_limits'
                      render={({ field }) => (
                        <FormItem className='min-w-0'>
                          <FormLabel className='sr-only'>
                            {t('Models')}
                          </FormLabel>
                          <FormControl>
                            <MultiSelect
                              options={models.map((model) => ({
                                label: model,
                                value: model,
                              }))}
                              selected={field.value}
                              onChange={field.onChange}
                              placeholder={t('Search and select models')}
                              className='min-h-9 rounded-md'
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>

                <FormField
                  control={form.control}
                  name='allow_ips'
                  render={({ field }) => <KeyIPWhitelist field={field} />}
                />
                <FormField
                  control={form.control}
                  name='allow_user_quota_query'
                  render={({ field }) => (
                    <FormItem className='mt-auto flex min-h-[60px] items-center justify-between gap-3 border-t pt-4'>
                      <div className='flex flex-col gap-0.5'>
                        <FormLabel className='text-[13px]'>
                          {t('Allow querying user quota')}
                        </FormLabel>
                        <FormDescription className='text-xs'>
                          {t(
                            'This key can read the remaining and used account quota.'
                          )}
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </section>
            </form>
          </Form>
          <DialogFooter className='m-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t bg-transparent px-5 py-4'>
            {!isUpdate && (
              <span className='text-muted-foreground me-auto flex min-w-0 items-center gap-1.5 text-xs leading-5'>
                <LockKeyhole
                  aria-hidden
                  className='hidden size-3.5 shrink-0 sm:block'
                />
                {t(
                  'Save the key after creation and configure password protection.'
                )}
              </span>
            )}
            <DialogClose
              render={<Button variant='outline' className='h-9 shrink-0' />}
            >
              {t('Cancel')}
            </DialogClose>
            <Button
              type='submit'
              form='api-key-form'
              disabled={!isFormInitialized || isSubmitting}
              className='h-9 shrink-0'
            >
              {isSubmitting && t('Saving...')}
              {!isSubmitting &&
                (isUpdate ? t('Save changes') : t('Create key'))}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={createdDialogOpen}
        onOpenChange={(nextOpen) => {
          setCreatedDialogOpen(nextOpen)
          if (!nextOpen) {
            const latestKey = createdKeys.at(-1)
            if (latestKey) {
              setCreationNotice({
                id: latestKey.id,
                name: latestKey.name,
                keyRevealPolicy: passwordRevealConfigured ? 'password' : 'once',
                expiresAt:
                  Date.now() + latestKey.key_reveal_window_seconds * 1000,
              })
            }
            setCreatedKeys([])
            setLoginPassword('')
          }
        }}
      >
        <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-xl'>
          <DialogHeader className='border-b pb-4'>
            <div className='flex items-start gap-3'>
              <span className='bg-primary/10 text-primary mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md'>
                <KeyRound className='size-4' aria-hidden='true' />
              </span>
              <div className='space-y-1'>
                <DialogTitle>{t('Save your API key')}</DialogTitle>
                <DialogDescription className='leading-relaxed'>
                  {t(
                    'Copy and save this key before the reveal window expires.'
                  )}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          {(hasPassword !== false ||
            status?.show_profile_password_setup !== false) && (
            <div className='bg-muted/20 space-y-3 rounded-lg border p-4'>
              <div className='flex items-start justify-between gap-4'>
                <div className='space-y-1'>
                  <div className='text-sm font-semibold'>
                    {t('Allow later key retrieval')}
                  </div>
                  <p className='text-muted-foreground max-w-md text-xs leading-relaxed'>
                    {hasPassword === false
                      ? t(
                          'To retrieve future keys with a password, set a login password in Profile → Account security before creating them.'
                        )
                      : t(
                          'Retrieving this key later requires your account login password. The password is never stored here.'
                        )}
                  </p>
                  {hasPassword === false && (
                    <a
                      className='text-primary text-sm underline'
                      target='_blank'
                      rel='noopener noreferrer'
                      href={localizedNavigationHref(
                        '/profile?tab=security',
                        i18n.language
                      )}
                    >
                      {t('Go to settings')}
                    </a>
                  )}
                </div>
                <Switch
                  disabled={hasPassword !== true}
                  checked={passwordRevealEnabled}
                  onCheckedChange={(checked) => {
                    setPasswordRevealEnabled(checked)
                    if (!checked) setLoginPassword('')
                  }}
                  aria-label={t('Allow later key retrieval')}
                />
              </div>
              {passwordRevealEnabled && (
                <div className='space-y-2 border-t pt-3'>
                  <PasswordInput
                    aria-label={t('Password')}
                    autoComplete='current-password'
                    value={loginPassword}
                    onChange={(event) => setLoginPassword(event.target.value)}
                  />
                  <p className='text-muted-foreground text-xs leading-relaxed'>
                    {t(
                      'The key can be copied without verification during the reveal window. After it expires, verify your login password to retrieve it. If no login password is set, generate a new key.'
                    )}
                  </p>
                </div>
              )}
            </div>
          )}
          <div className='space-y-3'>
            {createdKeys.map((item) => (
              <div
                key={`${item.name}:${item.key}`}
                data-slot='created-api-key-card'
                className='bg-background space-y-3 rounded-md border p-3'
              >
                <div className='flex min-w-0 items-start justify-between gap-3'>
                  <div className='min-w-0 space-y-0.5'>
                    <div className='text-muted-foreground text-xs'>
                      {t('Name')}
                    </div>
                    <div className='flex min-w-0 flex-wrap items-center gap-2'>
                      <span className='min-w-0 truncate text-sm font-medium'>
                        {item.name}
                      </span>
                      <Badge
                        variant={
                          passwordRevealEnabled || item.hasIPRestriction
                            ? 'success'
                            : 'warning'
                        }
                        className='h-6'
                      >
                        <ShieldCheck aria-hidden='true' />
                        {t('Protected')}
                      </Badge>
                    </div>
                  </div>
                </div>
                <div className='bg-muted/30 min-w-0 space-y-1.5 rounded-md border p-2.5'>
                  <div className='text-muted-foreground flex items-center gap-1.5 text-xs font-medium'>
                    <KeyRound className='size-3.5' aria-hidden='true' />
                    {t('API Key')}
                  </div>
                  <code className='bg-background block w-full min-w-0 overflow-x-auto rounded border px-2.5 py-2 text-xs whitespace-nowrap'>
                    {item.key}
                  </code>
                </div>
                <div className='flex min-w-0 items-stretch gap-2'>
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    className='h-9 min-w-0 flex-1 whitespace-nowrap'
                    onClick={async () => {
                      if (await copyToClipboard(item.key)) {
                        toast.success(t('Copied!'))
                      } else {
                        toast.error(t('Failed to copy API key'))
                      }
                    }}
                  >
                    <Copy className='size-3.5' />
                    {t('Copy')}
                  </Button>
                  {!isMobile &&
                    (onCreated || status?.show_ai_helper_import !== false) && (
                      <Button
                        type='button'
                        variant='outline'
                        size='sm'
                        className='h-9 min-w-0 flex-1 whitespace-nowrap'
                        disabled={
                          passwordRevealEnabled && !loginPassword.trim()
                        }
                        onClick={async () => {
                          if (!(await enablePasswordRevealForCreatedKeys())) {
                            return
                          }
                          if (onCreated) {
                            dismissCreatedKeyDialog()
                            onCreated(item.key, true, item)
                            return
                          }
                          const result = await getApiKey(item.id)
                          if (!result.success || !result.data) {
                            handleServerError(
                              result,
                              t(ERROR_MESSAGES.UNEXPECTED)
                            )
                            return
                          }
                          setResolvedKey(item.key)
                          setCurrentRow(result.data)
                          setOpen(
                            status?.show_ai_helper_import === true
                              ? 'ai-helper'
                              : 'cc-switch'
                          )
                          setCreationNotice({
                            id: item.id,
                            name: item.name,
                            keyRevealPolicy: passwordRevealEnabled
                              ? 'password'
                              : 'once',
                            expiresAt:
                              Date.now() +
                              item.key_reveal_window_seconds * 1000,
                          })
                          setCreatedDialogOpen(false)
                          setCreatedKeys([])
                          setLoginPassword('')
                        }}
                      >
                        <ArrowRightLeft className='size-3.5' />
                        {onCreated || status?.show_ai_helper_import !== true
                          ? t('Import to CC Switch')
                          : t('Import to AI Helper')}
                      </Button>
                    )}
                </div>
              </div>
            ))}
          </div>
          <DialogFooter className='gap-2 sm:justify-between'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='h-8 min-w-24'
              onClick={dismissCreatedKeyDialog}
            >
              {t('Later')}
            </Button>
            <Button
              type='button'
              size='sm'
              className='h-8 min-w-24'
              disabled={passwordRevealEnabled && !loginPassword.trim()}
              onClick={async () => {
                if (!(await enablePasswordRevealForCreatedKeys())) return
                const latestKey = createdKeys.at(-1)
                if (latestKey) {
                  setCreationNotice({
                    id: latestKey.id,
                    name: latestKey.name,
                    keyRevealPolicy: passwordRevealEnabled
                      ? 'password'
                      : 'once',
                    expiresAt:
                      Date.now() + latestKey.key_reveal_window_seconds * 1000,
                  })
                }
                setCreatedDialogOpen(false)
                setCreatedKeys([])
                setLoginPassword('')
              }}
            >
              <Check className='size-4' />
              {t('I have saved it')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {creationNotice && (
        <aside className='bg-card border-l-primary fixed right-4 bottom-4 z-[60] flex w-[min(460px,calc(100vw-2rem))] items-start gap-3 rounded-lg border border-l-4 p-3 shadow-xl sm:p-4'>
          <span className='bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-md'>
            <KeyRound className='size-4' aria-hidden='true' />
          </span>
          <div className='min-w-0 flex-1'>
            <div className='min-w-0 truncate text-sm font-semibold'>
              {t('New API key created')}
            </div>
            <div className='text-muted-foreground mt-0.5 text-xs leading-relaxed'>
              {creationNoticeDescription}
            </div>
            <div className='mt-3 flex min-w-0 items-center gap-2'>
              <span className='bg-muted min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-xs font-medium'>
                {creationNotice.name}
              </span>
              <Button
                type='button'
                size='sm'
                variant='outline'
                className='shrink-0'
                onClick={async () => {
                  const key = await resolveRealKey(
                    creationNotice.id,
                    creationNotice.keyRevealPolicy
                  )
                  if (!key) return
                  if (await copyToClipboard(key)) {
                    toast.success(t('Copied!'))
                  } else {
                    toast.error(t('Failed to copy API key'))
                  }
                }}
              >
                <Copy className='size-3.5' />
                {t('Copy new API key')}
              </Button>
            </div>
          </div>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Close')}
            onClick={() => setCreationNotice(null)}
          >
            <X className='size-4' />
          </Button>
        </aside>
      )}
    </>
  )
}
