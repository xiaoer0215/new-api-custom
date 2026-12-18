import { useQuery, useMutation } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ensureTestedModelMetadata } from '@/features/models/api'
import { getServerErrorMessage } from '@/lib/server-error-message'

import {
  fetchUpstreamModels,
  getChannelModelInventory,
  getChannelModelPublishEligibleTargets,
  probeChannelModels,
  type ChannelModelProbeResult,
} from '../../api'
import { runModelAvailabilityChecks } from '../../lib/model-availability'

type Result = {
  status: 'fetching' | 'testing' | 'complete' | 'error'
  upstream?: boolean
  probe?: ChannelModelProbeResult[]
  missing?: string[]
  error?: string
}

export function ModelPublishPresetDialog(props: {
  onClose: () => void
  onOpenReview?: () => void
  embedded?: boolean
  onOpenBatch: (
    models: string[],
    targets: number[],
    groups: Record<number, string[]>
  ) => void
}) {
  const { t } = useTranslation()
  const inventory = useQuery({
    queryKey: ['channel-model-inventory'],
    queryFn: getChannelModelInventory,
    retry: false,
  })
  const eligibleTargets = useQuery({
    queryKey: ['channel-model-publish-targets'],
    queryFn: getChannelModelPublishEligibleTargets,
    retry: false,
  })
  const [modelMode, setModelMode] = useState<'existing' | 'custom'>('existing')
  const [existingModel, setExistingModel] = useState('')
  const [modelText, setModelText] = useState('')
  const [selectedChannels, setSelectedChannels] = useState<number[]>([])
  const [confirmTest, setConfirmTest] = useState(false)
  const [targetGroupsByChannel, setTargetGroupsByChannel] = useState<
    Record<number, string[]>
  >({})
  const [channelSearch, setChannelSearch] = useState('')
  const [results, setResults] = useState<Record<number, Result>>({})
  const [failure, setFailure] = useState('')
  const Panel = props.embedded ? 'div' : DialogContent
  const checks = useRef<AbortController | null>(null)
  useEffect(() => () => checks.current?.abort(), [])
  const modelCatalog = useMemo(
    () =>
      [
        ...new Set(
          (inventory.data?.channels || []).flatMap((channel) =>
            channel.models
              .split(',')
              .map((model) => model.trim())
              .filter(Boolean)
          )
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [inventory.data]
  )
  const names = useMemo(() => {
    if (modelMode === 'existing') return existingModel ? [existingModel] : []
    return [
      ...new Set(
        modelText
          .split(/[\n,，]+/)
          .map((name) => name.trim())
          .filter(Boolean)
      ),
    ]
  }, [existingModel, modelMode, modelText])
  const channels = useMemo(
    () =>
      (inventory.data?.channels || []).filter(
        (channel) =>
          channel.status === 1 &&
          (channel.priority ?? 0) >= 0 &&
          (eligibleTargets.data || []).includes(channel.id)
      ),
    [eligibleTargets.data, inventory.data]
  )
  const filteredChannels = useMemo(() => {
    const search = channelSearch.trim().toLowerCase()
    if (!search) return channels
    return channels.filter((channel) =>
      `${channel.id} ${channel.name} ${channel.models}`
        .toLowerCase()
        .includes(search)
    )
  }, [channelSearch, channels])
  const autoMatch = modelMode === 'custom' && selectedChannels.length === 0
  const channelsToTest = useMemo(
    () =>
      filteredChannels.filter(
        (channel) =>
          (autoMatch || selectedChannels.includes(channel.id)) &&
          (
            targetGroupsByChannel[channel.id] ??
            channel.group
              .split(',')
              .map((group) => group.trim())
              .filter(Boolean)
          ).length > 0
      ),
    [autoMatch, filteredChannels, selectedChannels, targetGroupsByChannel]
  )
  const run = useMutation({
    mutationFn: async () => {
      if (!names.length || names.length > 50) {
        throw new Error(t('Enter between 1 and 50 model names'))
      }
      if (names.some((name) => new TextEncoder().encode(name).length > 255)) {
        throw new Error(t('Model names must be 255 bytes or fewer'))
      }
      checks.current?.abort()
      const controller = new AbortController()
      checks.current = controller
      setResults({})
      setFailure('')
      const successfulModels = new Set<string>()
      const passed = new Set<number>()
      await runModelAvailabilityChecks(
        channelsToTest,
        async (channel) => {
          const update = (result: Result) => {
            if (!controller.signal.aborted) {
              setResults((current) => ({ ...current, [channel.id]: result }))
            }
          }
          let upstreamMatch = false
          update({ status: 'fetching' })
          try {
            const upstream = await fetchUpstreamModels(
              channel.id,
              controller.signal
            )
            if (!upstream.success) {
              throw new Error(
                getServerErrorMessage(upstream, t('Failed to fetch models'))
              )
            }
            const availableUpstream = upstream.data || []
            const missing = names.filter(
              (name) => !availableUpstream.includes(name)
            )
            upstreamMatch = missing.length === 0
            const testable = names.filter((name) => !missing.includes(name))
            let probe: ChannelModelProbeResult[] = []
            if (testable.length > 0) {
              update({ status: 'testing', upstream: true })
              probe = await probeChannelModels(
                channel.id,
                testable,
                undefined,
                controller.signal
              )
              probe
                .filter((item) => item.available)
                .forEach((item) => successfulModels.add(item.model))
            }
            if (
              upstreamMatch &&
              names.every((name) =>
                probe.some((item) => item.model === name && item.available)
              )
            ) {
              passed.add(channel.id)
            }
            update({
              status: 'complete',
              upstream: upstreamMatch,
              probe,
              missing,
            })
          } catch (error) {
            update({
              status: 'error',
              upstream: upstreamMatch,
              error: getServerErrorMessage(error),
            })
          }
        },
        controller.signal
      )
      if (controller.signal.aborted) return
      if (autoMatch) {
        setSelectedChannels(
          channelsToTest
            .filter((channel) => passed.has(channel.id))
            .map((channel) => channel.id)
        )
      }
      if (modelMode === 'custom') {
        for (const name of successfulModels) {
          const response = await ensureTestedModelMetadata(name)
          if (
            !response.success &&
            !response.message?.toLowerCase().includes('already exists')
          ) {
            throw new Error(
              response.message ||
                t('Failed to add the tested model to the model list')
            )
          }
        }
      }
    },
    onSuccess: () => {
      setFailure('')
      toast.success(t('Upstream fetch and availability tests completed'))
    },
    onError: (error) => setFailure(getServerErrorMessage(error)),
  })
  const usable = autoMatch
    ? []
    : channelsToTest.filter(
        (channel) =>
          !results[channel.id]?.missing?.length &&
          results[channel.id]?.probe?.length === names.length &&
          results[channel.id]?.probe?.every((item) => item.available)
      )
  const targetGroups = Object.fromEntries(
    usable.map((channel) => [
      channel.id,
      targetGroupsByChannel[channel.id] ??
        channel.group
          .split(',')
          .map((group) => group.trim())
          .filter(Boolean),
    ])
  ) as Record<number, string[]>
  const targetGroupCount = Object.values(targetGroups).reduce(
    (count, groups) => count + groups.length,
    0
  )
  let selectionStatus = `${t('Selected')} · ${t('{{count}} channels', { count: channelsToTest.length })}`
  if (inventory.isError || eligibleTargets.isError) {
    selectionStatus = getServerErrorMessage(
      inventory.error ?? eligibleTargets.error
    )
  } else if (!names.length) {
    selectionStatus =
      modelMode === 'custom' ? t('Enter model names') : t('Select a model')
  } else if (names.length > 50) {
    selectionStatus = t('Enter between 1 and 50 model names')
  } else if (autoMatch) {
    selectionStatus = channelsToTest.length
      ? t('Test range: {{count}} channels', { count: channelsToTest.length })
      : t('No matching channels')
  } else if (!channelsToTest.length) {
    selectionStatus = filteredChannels.some((c) =>
      selectedChannels.includes(c.id)
    )
      ? t('No target groups')
      : t('Please select at least one channel')
  }
  const model = names.join(', ')
  const selectModel = (value: string) => {
    setExistingModel(value)
    setSelectedChannels([])
    setTargetGroupsByChannel({})
    setResults({})
  }
  const toggleChannel = (channelId: number, checked: boolean) => {
    setResults({})
    setSelectedChannels((current) =>
      checked
        ? [...new Set([...current, channelId])]
        : current.filter((id) => id !== channelId)
    )
  }
  const toggleTargetGroup = (
    channelId: number,
    group: string,
    defaultGroups: string[],
    checked: boolean
  ) => {
    setResults({})
    setTargetGroupsByChannel((current) => {
      const selected = current[channelId] ?? defaultGroups
      return {
        ...current,
        [channelId]: checked
          ? [...new Set([...selected, group])]
          : selected.filter((value) => value !== group),
      }
    })
  }
  const probeFailureLabel = (result: Result) => {
    const code = result.probe
      ?.find((item) => !item.available)
      ?.error_code.toLowerCase()
    if (
      code?.includes('balance') ||
      code?.includes('quota') ||
      code?.includes('insufficient')
    ) {
      return t('Insufficient balance')
    }
    if (
      result.error ||
      code?.includes('timeout') ||
      code?.includes('connection') ||
      code?.includes('network')
    ) {
      return t('Website access failed')
    }
    return t('Unavailable')
  }
  return (
    <Dialog
      open={!props.embedded}
      onOpenChange={(open) => {
        if (!open && !run.isPending) props.onClose()
      }}
    >
      <Panel
        className={
          props.embedded
            ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
            : 'flex max-h-[90dvh] w-[calc(100vw-2rem)] flex-col overflow-hidden sm:max-w-4xl'
        }
      >
        <DialogHeader>
          <div className='flex flex-wrap items-center justify-between gap-2 pe-6'>
            <DialogTitle>{t('Model publishing preset')}</DialogTitle>
            {props.onOpenReview && (
              <Button
                tone='violet'
                type='button'
                variant='ghost'
                size='sm'
                disabled={run.isPending}
                onClick={props.onOpenReview}
              >
                {t('Batch test configured channel models')}
              </Button>
            )}
          </div>
          <DialogDescription>
            {t(
              'Select a model and channel groups, then fetch and test upstream support before publishing.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className='min-h-0 flex-1 space-y-4 overflow-y-auto'>
          <div className='grid gap-3 pt-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end'>
            <div className='space-y-2'>
              <Label>{t('Model source')}</Label>
              <div className='flex gap-1 rounded-md border p-1'>
                <Button
                  type='button'
                  size='sm'
                  variant={modelMode === 'existing' ? 'secondary' : 'ghost'}
                  aria-pressed={modelMode === 'existing'}
                  disabled={run.isPending}
                  onClick={() => {
                    setModelMode('existing')
                    setModelText('')
                    setSelectedChannels([])
                    setTargetGroupsByChannel({})
                    setResults({})
                  }}
                >
                  {t('Existing model')}
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant={modelMode === 'custom' ? 'secondary' : 'ghost'}
                  aria-pressed={modelMode === 'custom'}
                  disabled={run.isPending}
                  onClick={() => {
                    setModelMode('custom')
                    setExistingModel('')
                    setSelectedChannels([])
                    setTargetGroupsByChannel({})
                    setResults({})
                  }}
                >
                  {t('Custom model')}
                </Button>
              </div>
            </div>
            {modelMode === 'existing' ? (
              <div className='space-y-2'>
                <Label>{t('Select a model')}</Label>
                <Select
                  value={existingModel}
                  onValueChange={(value) => selectModel(String(value || ''))}
                  disabled={run.isPending || inventory.isLoading}
                >
                  <SelectTrigger
                    className='w-full'
                    aria-label={t('Select a model')}
                  >
                    <SelectValue placeholder={t('Select a model')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {modelCatalog.map((name) => (
                        <SelectItem key={name} value={name}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className='space-y-2'>
                <Label htmlFor='publish-models'>{t('Enter model names')}</Label>
                <Textarea
                  id='publish-models'
                  value={modelText}
                  onChange={(event) => {
                    setFailure('')
                    setModelText(event.target.value)
                    setResults({})
                  }}
                  placeholder={t('For example: gpt-6, gpt-6.1')}
                  disabled={run.isPending}
                  rows={2}
                />
              </div>
            )}
          </div>
          {model && (
            <div className='bg-muted/20 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm'>
              <span className='min-w-0 font-medium break-all'>{model}</span>
              {modelMode === 'existing' ? (
                <Badge variant='outline'>
                  {t('{{count}} associated channels', {
                    count: channels.filter((channel) =>
                      channel.models
                        .split(',')
                        .some((name) => name.trim() === names[0])
                    ).length,
                  })}
                </Badge>
              ) : (
                <Badge variant='outline'>{t('New model')}</Badge>
              )}
              {!autoMatch && (
                <span className='text-muted-foreground text-xs'>
                  {t(
                    'Select target channels and groups separately for each channel.'
                  )}
                </span>
              )}
            </div>
          )}
          <div className='space-y-2'>
            <div className='flex flex-wrap items-end justify-between gap-2'>
              <div className='space-y-2'>
                <Label>{t('Channel models and target groups')}</Label>
                <p className='text-muted-foreground mt-1 text-xs'>
                  {t('{{count}} enabled channels', {
                    count: filteredChannels.length,
                  })}
                </p>
                <label className='flex items-center gap-2 text-xs'>
                  <Checkbox
                    aria-label={t('Select all matching channels')}
                    checked={
                      filteredChannels.length > 0 &&
                      filteredChannels.every((channel) =>
                        selectedChannels.includes(channel.id)
                      )
                    }
                    disabled={run.isPending || !filteredChannels.length}
                    onCheckedChange={(checked) => {
                      setResults({})
                      setSelectedChannels((current) => {
                        const matchingIds = new Set(
                          filteredChannels.map((channel) => channel.id)
                        )
                        const otherIds = current.filter(
                          (id) => !matchingIds.has(id)
                        )
                        return checked
                          ? [
                              ...otherIds,
                              ...filteredChannels.map((channel) => channel.id),
                            ]
                          : otherIds
                      })
                    }}
                  />
                  {t('Select all matching channels')}
                </label>
              </div>
              <Input
                className='sm:max-w-64'
                aria-label={t('Search channels or models')}
                placeholder={t('Search channels or models')}
                value={channelSearch}
                onChange={(event) => setChannelSearch(event.target.value)}
                disabled={run.isPending}
              />
            </div>
            <div className='space-y-2'>
              {filteredChannels.map((channel) => {
                const configuredModels = channel.models
                  .split(',')
                  .map((name) => name.trim())
                  .filter(Boolean)
                const linked =
                  names.length > 0 &&
                  names.every((name) => configuredModels.includes(name))
                const availableGroups = channel.group
                  .split(',')
                  .map((group) => group.trim())
                  .filter(Boolean)
                const selectedGroups =
                  targetGroupsByChannel[channel.id] ?? availableGroups
                const result = results[channel.id]
                let resultLabel = t('Unavailable')
                if (result?.status === 'fetching') {
                  resultLabel = t('Fetching models...')
                } else if (result?.status === 'testing') {
                  resultLabel = t('Testing model availability...')
                } else if (result?.missing?.length) {
                  resultLabel = t('Not returned by upstream')
                } else if (result?.status === 'error') {
                  resultLabel = result.upstream
                    ? probeFailureLabel(result)
                    : t('Website access failed')
                } else if (result?.probe?.some((item) => !item.available)) {
                  resultLabel = probeFailureLabel(result)
                } else if (
                  result?.probe?.length === names.length &&
                  result.probe.every((item) => item.available)
                ) {
                  resultLabel = t('Available')
                }
                return (
                  <div
                    key={channel.id}
                    data-selected={selectedChannels.includes(channel.id)}
                    className='data-[selected=true]:border-primary/50 data-[selected=true]:bg-primary/5 grid min-w-0 gap-3 rounded-md border p-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center'
                  >
                    <label className='flex min-w-0 items-start gap-2'>
                      <Checkbox
                        aria-label={t('Select channel {{channel}}', {
                          channel: channel.name,
                        })}
                        checked={selectedChannels.includes(channel.id)}
                        onCheckedChange={(checked) =>
                          toggleChannel(channel.id, Boolean(checked))
                        }
                        disabled={run.isPending}
                      />
                      <span className='min-w-0'>
                        <span className='block truncate text-sm font-medium'>
                          #{channel.id} {channel.name}
                        </span>
                        <span className='text-muted-foreground mt-1 block truncate text-xs'>
                          {configuredModels.length
                            ? configuredModels.join(', ')
                            : t('No models configured')}
                        </span>
                      </span>
                    </label>
                    <div className='flex flex-wrap items-center gap-1 text-xs'>
                      <span className='text-muted-foreground'>
                        {t('Selected models status')}:{' '}
                      </span>
                      <Badge variant={linked ? 'secondary' : 'outline'}>
                        {linked ? t('Already associated') : t('Not associated')}
                      </Badge>
                      {result && (
                        <Badge
                          variant={
                            result.status === 'error' ||
                            result.missing?.length ||
                            result.probe?.some((item) => !item.available)
                              ? 'destructive'
                              : 'secondary'
                          }
                          title={result.error ?? result.missing?.join(', ')}
                          className='max-w-full break-all whitespace-normal'
                        >
                          {resultLabel}
                        </Badge>
                      )}
                    </div>
                    <div className='flex min-w-0 flex-wrap gap-x-3 gap-y-1'>
                      {availableGroups.map((group) => (
                        <label
                          key={group}
                          className='flex min-w-0 items-center gap-1.5 text-xs break-all'
                        >
                          <Checkbox
                            aria-label={t('{{channel}}: {{group}}', {
                              channel: channel.name,
                              group,
                            })}
                            checked={selectedGroups.includes(group)}
                            onCheckedChange={(checked) =>
                              toggleTargetGroup(
                                channel.id,
                                group,
                                availableGroups,
                                Boolean(checked)
                              )
                            }
                            disabled={run.isPending}
                          />
                          {group}
                        </label>
                      ))}
                      {!availableGroups.length && (
                        <span className='text-muted-foreground text-xs'>
                          {t('No target groups')}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
              {!filteredChannels.length && (
                <p className='text-muted-foreground py-6 text-center text-sm'>
                  {t('No matching channels')}
                </p>
              )}
            </div>
          </div>
        </div>
        <DialogFooter
          className={
            props.embedded
              ? 'm-0 mt-3 shrink-0 flex-col flex-wrap items-stretch rounded-none bg-transparent px-0 pt-3 pb-0 sm:items-center'
              : 'flex-col flex-wrap sm:items-center'
          }
        >
          <div
            role='status'
            className='text-muted-foreground min-w-0 text-xs sm:me-auto sm:flex-1'
          >
            {failure || selectionStatus}
          </div>
          <Button
            variant={usable.length ? 'outline' : 'default'}
            onClick={() => (autoMatch ? setConfirmTest(true) : run.mutate())}
            disabled={
              run.isPending ||
              !names.length ||
              names.length > 50 ||
              !channelsToTest.length
            }
          >
            <RefreshCw className={run.isPending ? 'animate-spin' : ''} />
            {run.isPending
              ? t('Fetching and testing...')
              : t('Fetch and test upstream')}
          </Button>
          {!props.embedded && (
            <Button
              variant='outline'
              onClick={props.onClose}
              disabled={run.isPending}
            >
              {t('Close')}
            </Button>
          )}
          <Button
            disabled={
              run.isPending ||
              !names.length ||
              names.length > 50 ||
              !!failure ||
              targetGroupCount === 0 ||
              !usable.length
            }
            onClick={() =>
              props.onOpenBatch(
                names,
                usable.map((channel) => channel.id),
                targetGroups
              )
            }
          >
            {t('Publish available models ({{count}} channels)', {
              count: usable.length,
            })}
          </Button>
        </DialogFooter>
        <ConfirmDialog
          open={confirmTest}
          onOpenChange={setConfirmTest}
          title={t('Test range: {{count}} channels', {
            count: channelsToTest.length,
          })}
          desc={t('Only channels that pass all model tests will be selected.')}
          confirmText={t('Start testing')}
          disabled={run.isPending || !channelsToTest.length}
          handleConfirm={() => {
            setConfirmTest(false)
            run.mutate()
          }}
        >
          <div className='max-h-[45dvh] space-y-2 overflow-y-auto text-sm break-all'>
            <p className='font-medium'>{model}</p>
            <ul className='divide-y'>
              {channelsToTest.map((channel) => (
                <li className='py-1.5' key={channel.id}>
                  #{channel.id} {channel.name}
                </li>
              ))}
            </ul>
          </div>
        </ConfirmDialog>
      </Panel>
    </Dialog>
  )
}
