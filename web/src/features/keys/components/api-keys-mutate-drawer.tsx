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
  Settings2,
  WalletCards,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm, type SubmitErrorHandler } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { DateTimePicker } from '@/components/datetime-picker'
import {
  SideDrawerSection,
  SideDrawerSectionHeader,
  sideDrawerContentClassName,
  sideDrawerFooterClassName,
  sideDrawerFormClassName,
  sideDrawerHeaderClassName,
  sideDrawerSwitchItemClassName,
} from '@/components/drawer-layout'
import { MultiSelect } from '@/components/multi-select'
import { PasswordInput } from '@/components/password-input'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Dialog,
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
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { getUserProfile } from '@/features/profile/api'
import { localizedNavigationHref } from '@/i18n/language-routing'
import { useStatus } from '@/hooks/use-status'
import { getUserGroups } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { getCurrencyDisplay, getCurrencyLabel } from '@/lib/currency'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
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

type ApiKeyMutateDrawerProps = {
  onCreated?: (secret: string, importToCcs: boolean, token: Pick<ApiKey, 'id' | 'name'>) => void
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
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(true)
  useEffect(() => {
    if (open) setAdvancedOpen(true)
  }, [open])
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
  const models =
    groups.find((group) => group.value === selectedGroup)?.models ?? []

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
          if (secrets.length === 1) onCreated?.(secrets[0].key, false, secrets[0])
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

  const handleSetExpiry = (months: number, days: number, hours: number) => {
    if (months === 0 && days === 0 && hours === 0) {
      form.setValue('expired_time', null)
      return
    }

    const now = new Date()
    now.setMonth(now.getMonth() + months)
    now.setDate(now.getDate() + days)
    now.setHours(now.getHours() + hours)

    form.setValue('expired_time', now)
  }

  const { meta: currencyMeta } = getCurrencyDisplay()
  const currencyLabel = getCurrencyLabel()
  const tokensOnly = currencyMeta.kind === 'tokens'
  const quotaLabel = t('Quota ({{currency}})', { currency: currencyLabel })
  const quotaPlaceholder = tokensOnly
    ? t('Enter quota in tokens')
    : t('Enter quota in {{currency}}', { currency: currencyLabel })
  const unlimitedQuota = form.watch('unlimited_quota')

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
      <Sheet
        open={open}
        onOpenChange={(v) => {
          onOpenChange(v)
        }}
      >
        <SheetContent
          className={sideDrawerContentClassName('max-w-none sm:!max-w-[620px]')}
        >
          <SheetHeader className={sideDrawerHeaderClassName()}>
            <SheetTitle>
              {isUpdate ? t('Update API Key') : t('Create API Key')}
            </SheetTitle>
            <SheetDescription>
              {isUpdate
                ? t('Update the API key by providing necessary info.')
                : t('Add a new API key by providing necessary info.')}
            </SheetDescription>
          </SheetHeader>
          <Form {...form}>
            <form
              id='api-key-form'
              onSubmit={form.handleSubmit(onSubmit, onInvalid)}
              aria-busy={!isFormInitialized}
              inert={!isFormInitialized || isSubmitting ? true : undefined}
              className={sideDrawerFormClassName('gap-5')}
            >
              <SideDrawerSection>
                <SideDrawerSectionHeader
                  title={t('Basic Information')}
                  description={t('Set API key basic information')}
                  icon={<KeyRound className='size-4' />}
                  iconTone='info'
                />
                <FormField
                  control={form.control}
                  name='name'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Name')}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder={t('Enter a name')} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name='group'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Group')}</FormLabel>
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

                {selectedGroup === 'auto' && (
                  <FormField
                    control={form.control}
                    name='auto_groups'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Auto group order')}</FormLabel>
                        <FormDescription>
                          {t('When a token uses the auto group, the system tries groups from top to bottom until it finds an available group.')}
                        </FormDescription>
                        <FormControl>
                          <AutoGroupOrderEditor
                            value={field.value}
                            mode={autoGroupsMode}
                            options={groups}
                            globalOptions={globalAutoGroupOptions}
                            maxCount={maxAutoGroups}
                            onChange={({ groups, mode }) => {
                              form.setValue('auto_groups_mode', mode, { shouldDirty: true })
                              form.setValue('auto_groups', groups, { shouldDirty: true, shouldValidate: true })
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name='expired_time'
                  render={({ field }) => (
                    <FormItem>
                      <div className='flex items-center justify-between gap-2'>
                        <FormLabel>{t('Expiration Time')}</FormLabel>
                        <div className='flex items-center gap-2'>
                          {!field.value && (
                            <span className='text-muted-foreground text-xs'>
                              {t('Never expires')}
                            </span>
                          )}
                          <FormControl>
                            <Switch
                              checked={!!field.value}
                              onCheckedChange={(on) =>
                                on
                                  ? handleSetExpiry(1, 0, 0)
                                  : field.onChange(null)
                              }
                            />
                          </FormControl>
                        </div>
                      </div>
                      {field.value && (
                        <div className='grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center'>
                          <DateTimePicker
                            value={field.value ?? undefined}
                            onChange={field.onChange}
                            placeholder={t('Never expires')}
                            className='min-w-0 [&_input[type=time]]:w-24 sm:[&_input[type=time]]:w-32'
                          />
                          <div className='grid grid-cols-3 gap-2 sm:flex'>
                            <Button
                              type='button'
                              variant='outline'
                              size='sm'
                              className='px-2 text-xs sm:px-3 sm:text-sm'
                              onClick={() => handleSetExpiry(1, 0, 0)}
                            >
                              {t('1 Month')}
                            </Button>
                            <Button
                              type='button'
                              variant='outline'
                              size='sm'
                              className='px-2 text-xs sm:px-3 sm:text-sm'
                              onClick={() => handleSetExpiry(0, 1, 0)}
                            >
                              {t('1 Day')}
                            </Button>
                            <Button
                              type='button'
                              variant='outline'
                              size='sm'
                              className='px-2 text-xs sm:px-3 sm:text-sm'
                              onClick={() => handleSetExpiry(0, 0, 1)}
                            >
                              {t('1 Hour')}
                            </Button>
                          </div>
                        </div>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {!isUpdate && (
                  <FormField
                    control={form.control}
                    name='tokenCount'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Quantity')}</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            type='number'
                            min='1'
                            placeholder={t('Number of keys to create')}
                            onChange={(e) =>
                              field.onChange(
                                Number.parseInt(e.target.value, 10) || 1
                              )
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {t(
                            'Create multiple API keys at once (random suffix will be added to names)'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
              </SideDrawerSection>

              <SideDrawerSection>
                <SideDrawerSectionHeader
                  title={t('Quota Settings')}
                  description={t('Set quota amount and limits')}
                  icon={<WalletCards className='size-4' />}
                  iconTone='success'
                />
                {!unlimitedQuota && (
                  <FormField
                    control={form.control}
                    name='remain_quota_dollars'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{quotaLabel}</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            type='number'
                            step={tokensOnly ? 1 : 0.01}
                            placeholder={quotaPlaceholder}
                            onChange={(e) =>
                              field.onChange(
                                Number.parseFloat(e.target.value) || 0
                              )
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {tokensOnly
                            ? t('Enter the quota amount in tokens')
                            : t('Enter the quota amount in {{currency}}', {
                                currency: currencyLabel,
                              })}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name='unlimited_quota'
                  render={({ field }) => (
                    <FormItem className={sideDrawerSwitchItemClassName()}>
                      <div className='flex flex-col gap-0.5'>
                        <FormLabel className='text-sm'>
                          {t('Unlimited Quota')}
                        </FormLabel>
                        <FormDescription className='text-xs'>
                          {t('Enable unlimited quota for this API key')}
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
              </SideDrawerSection>

              <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
                <SideDrawerSection>
                  <CollapsibleTrigger
                    render={
                      <button
                        type='button'
                        className='hover:bg-muted/40 flex w-full items-center gap-3 rounded-md py-1.5 text-left transition-colors'
                      />
                    }
                  >
                    <SideDrawerSectionHeader
                      className='flex-1'
                      title={t('Advanced Settings')}
                      description={t('Set API key access restrictions')}
                      icon={<Settings2 className='size-4' />}
                    />
                    <ChevronDown
                      className={cn(
                        'text-muted-foreground size-4 shrink-0 transition-transform',
                        advancedOpen && 'rotate-180'
                      )}
                    />
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className='flex flex-col gap-4 pt-2'>
                      <FormField
                        control={form.control}
                        name='model_limits'
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{t('Model Limits')}</FormLabel>
                            <FormControl>
                              <MultiSelect
                                options={models.map((model) => ({
                                  label: model,
                                  value: model,
                                }))}
                                selected={field.value}
                                onChange={field.onChange}
                                placeholder={t(
                                  'Select models (empty for allow all)'
                                )}
                              />
                            </FormControl>
                            <FormDescription>
                              {t(
                                'Limit which models can be used with this key'
                              )}
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name='allow_ips'
                        render={({ field }) => <KeyIPWhitelist field={field} />}
                      />
                      <FormField
                        control={form.control}
                        name='allow_user_quota_query'
                        render={({ field }) => (
                          <FormItem className={sideDrawerSwitchItemClassName()}>
                            <div className='flex flex-col gap-0.5'>
                              <FormLabel className='text-sm'>
                                {t('Allow querying user quota')}
                              </FormLabel>
                              <FormDescription className='text-xs'>
                                {t(
                                  "When enabled, this API key can be used to check your account's remaining and used quota."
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
                    </div>
                  </CollapsibleContent>
                </SideDrawerSection>
              </Collapsible>
            </form>
          </Form>
          <SheetFooter className={sideDrawerFooterClassName()}>
            <SheetClose
              render={<Button variant='outline' className='w-full sm:w-auto' />}
            >
              {t('Close')}
            </SheetClose>
            <Button
              type='button'
              onClick={form.handleSubmit(onSubmit, onInvalid)}
              disabled={!isFormInitialized || isSubmitting}
              className='w-full sm:w-auto'
            >
              {isSubmitting ? t('Saving...') : t('Save changes')}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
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
                  {t('Copy and save this key before the reveal window expires.')}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          {(hasPassword !== false || status?.show_profile_password_setup !== false) && <div className='bg-muted/20 space-y-3 rounded-lg border p-4'>
            <div className='flex items-start justify-between gap-4'>
              <div className='space-y-1'>
                <div className='text-sm font-semibold'>
                  {t('Allow later key retrieval')}
                </div>
                <p className='text-muted-foreground max-w-md text-xs leading-relaxed'>
                  {hasPassword === false
                    ? t('To retrieve future keys with a password, set a login password in Profile → Account security before creating them.')
                    : t('Retrieving this key later requires your account login password. The password is never stored here.')}
                </p>
                {hasPassword === false && (
                  <a className='text-primary text-sm underline' target='_blank' rel='noopener noreferrer'
                    href={localizedNavigationHref('/profile?tab=security', i18n.language)}>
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
          </div>}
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
                      <span
                        className={
                          passwordRevealEnabled || item.hasIPRestriction
                            ? 'inline-flex h-6 shrink-0 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'inline-flex h-6 shrink-0 items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 text-xs font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                        }
                      >
                        <ShieldCheck className='size-3.5' aria-hidden='true' />
                        {t('Protected')}
                      </span>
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
                  {(onCreated || status?.show_ai_helper_import !== false) && <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    className='h-9 min-w-0 flex-1 whitespace-nowrap'
                    disabled={passwordRevealEnabled && !loginPassword.trim()}
                    onClick={async () => {
                      if (!(await enablePasswordRevealForCreatedKeys())) return
                      if (onCreated) {
                        dismissCreatedKeyDialog()
                        onCreated(item.key, true, item)
                        return
                      }
                      const result = await getApiKey(item.id)
                      if (!result.success || !result.data) {
                        handleServerError(result, t(ERROR_MESSAGES.UNEXPECTED))
                        return
                      }
                      setResolvedKey(item.key)
                      setCurrentRow(result.data)
                      setOpen('ai-helper')
                      setCreationNotice({
                        id: item.id,
                        name: item.name,
                        keyRevealPolicy: passwordRevealEnabled
                          ? 'password'
                          : 'once',
                        expiresAt:
                          Date.now() + item.key_reveal_window_seconds * 1000,
                      })
                      setCreatedDialogOpen(false)
                      setCreatedKeys([])
                      setLoginPassword('')
                    }}
                  >
                    <ArrowRightLeft className='size-3.5' />
                    {onCreated ? t('Import to CC Switch') : t('Import to AI Helper')}
                  </Button>}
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
