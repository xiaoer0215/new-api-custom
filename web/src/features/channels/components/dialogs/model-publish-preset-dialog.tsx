import { useQuery, useMutation } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Alert, AlertDescription } from '@/components/ui/alert'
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
  const channelsToTest = useMemo(
    () =>
      filteredChannels.filter(
        (channel) =>
          selectedChannels.includes(channel.id) &&
          (
            targetGroupsByChannel[channel.id] ??
            channel.group
              .split(',')
              .map((group) => group.trim())
              .filter(Boolean)
          ).length > 0
      ),
    [filteredChannels, selectedChannels, targetGroupsByChannel]
  )
  const run = useMutation({
    mutationFn: async () => {
      if (!names.length || names.length > 50) {
        throw new Error(t('Enter between 1 and 50 model names'))
      }
      if (names.some((name) => name.length > 255)) {
        throw new Error(t('Model names must be 255 bytes or fewer'))
      }
      checks.current?.abort()
      const controller = new AbortController()
      checks.current = controller
      setResults({})
      setFailure('')
      const successfulModels = new Set<string>()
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
  const usable = channelsToTest.filter(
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
          <DialogTitle>{t('Model publishing preset')}</DialogTitle>
          <DialogDescription>
            {t(
              'Select a model and channel groups, then fetch and test upstream support before publishing.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className='min-h-0 flex-1 space-y-4 overflow-y-auto'>
          <div className='grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)_auto] sm:items-end'>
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
                    setModelText(event.target.value)
                    setResults({})
                  }}
                  placeholder={t('For example: gpt-6, gpt-6.1')}
                  disabled={run.isPending}
                  rows={2}
                />
              </div>
            )}
            {props.onOpenReview && (
              <Button
                type='button'
                variant='outline'
                disabled={run.isPending}
                onClick={props.onOpenReview}
              >
                {t('Batch test configured channel models')}
              </Button>
            )}
          </div>
          {model && (
            <div className='bg-muted/20 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm'>
              <span className='font-medium'>{model}</span>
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
              <span className='text-muted-foreground text-xs'>
                {t(
                  'Select target channels and groups separately for each channel.'
                )}
              </span>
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
                const linked = !!model && configuredModels.includes(model)
                const availableGroups = channel.group
                  .split(',')
                  .map((group) => group.trim())
                  .filter(Boolean)
                const selectedGroups =
                  targetGroupsByChannel[channel.id] ?? availableGroups
                const result = results[channel.id]
                let resultLabel = t('Unavailable')
                if (result?.missing?.length) {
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
                    className='grid gap-3 rounded-md border p-3 sm:grid-cols-[minmax(200px,1.1fr)_minmax(180px,1fr)_minmax(200px,1fr)_auto] sm:items-center'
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
                    <div className='text-xs'>
                      <span className='text-muted-foreground'>
                        {t('Selected models status')}:{' '}
                      </span>
                      <Badge variant={linked ? 'secondary' : 'outline'}>
                        {linked ? t('Already associated') : t('Not associated')}
                      </Badge>
                    </div>
                    <div className='flex flex-wrap gap-x-3 gap-y-1'>
                      {availableGroups.map((group) => (
                        <label
                          key={group}
                          className='flex items-center gap-1.5 text-xs'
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
                    {result && (
                      <Badge
                        variant={
                          result.status === 'error' ? 'destructive' : 'outline'
                        }
                        title={result.error}
                      >
                        {resultLabel}
                      </Badge>
                    )}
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
          <div className='flex items-center justify-between gap-2'>
            <span className='text-muted-foreground text-xs'>
              {t('{{count}} matching channels', {
                count: filteredChannels.length,
              })}
            </span>
            <Button
              variant='outline'
              onClick={() => run.mutate()}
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
          </div>
          {failure && (
            <Alert variant='destructive'>
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          )}
          <div className='space-y-2'>
            {channelsToTest.map((channel) => {
              const result = results[channel.id]
              const available =
                !result?.missing?.length &&
                result?.probe?.length === names.length &&
                result.probe.every((item) => item.available)
              return (
                <div
                  key={channel.id}
                  className='flex items-center justify-between gap-3 rounded border p-2 text-sm'
                >
                  <span className='min-w-0 truncate'>
                    #{channel.id} {channel.name}{' '}
                    <span className='text-muted-foreground'>
                      ({channel.group || t('Unassigned')})
                    </span>
                  </span>
                  {(() => {
                    if (!result) {
                      return <Badge variant='outline'>{t('Not tested')}</Badge>
                    }
                    if (
                      result.status === 'fetching' ||
                      result.status === 'testing'
                    ) {
                      return (
                        <Badge variant='outline'>
                          {result.status === 'fetching'
                            ? t('Fetching models...')
                            : t('Testing model availability...')}
                        </Badge>
                      )
                    }
                    if (result.status === 'error') {
                      return (
                        <Badge variant='destructive' title={result.error}>
                          {result.upstream
                            ? probeFailureLabel(result)
                            : t('Website access failed')}
                        </Badge>
                      )
                    }
                    if (available) {
                      return <Badge variant='secondary'>{t('Available')}</Badge>
                    }
                    return (
                      <Badge variant='destructive'>
                        {result.upstream
                          ? t('Unavailable')
                          : t('Not returned by upstream')}
                      </Badge>
                    )
                  })()}
                </div>
              )
            })}
          </div>
        </div>
        <DialogFooter>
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
      </Panel>
    </Dialog>
  )
}
