import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { toIntlLocale } from '@/i18n/languages'
import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { qualityData } from './api'
import { CapabilityChecks } from './capability-checks'
import { monitorRefresh } from './refresh'

type Task = {
  id: number
  channel_id: number
  model: string
  next_due: number
  lease: number
  blocked: boolean
  blocked_groups?: string[]
  awaiting_recovery?: boolean
  last_status: string
}
type Count = {
  channel_id: number
  model: string
  status: string
  count: number
  latest: number
}
type Group = { tasks: Task[]; counts: Count[] }
type Run = {
  candy?: { status: 'pass' | 'fail' | 'missing' | 'invalid'; answer?: string }
  reference_level?: number
  failure_reason?: string
  duration_ms?: number
  model: string
  recorded: number
  status: string
  criteria: Record<string, { grade: string; evidence: string }> | null
  svg?: string
}

function CandyResult({ candy }: { candy?: Run['candy'] }) {
  const { t } = useTranslation()
  let label = t('No data')
  if (candy?.status === 'pass' || candy?.status === 'fail') {
    label = [candy.answer, candy.status === 'pass' ? t('Passed') : t('Failed')]
      .filter(Boolean)
      .join(' · ')
  } else if (candy) {
    label = t('Candy answer missing or invalid')
  }
  return (
    <span>
      {t('Candy puzzle')} · {label}
    </span>
  )
}

// oxlint-disable-next-line react/only-export-components -- public hook used by the monitor page
export function useQualityResults(enabled: boolean) {
  const user = useAuthStore((s) => s.auth.user)
  const canRead = hasPermission(
    user,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.READ
  )
  return useQuery({
    queryKey: ['quality-results', user?.id],
    enabled: enabled && canRead,
    ...monitorRefresh,
    queryFn: async () => {
      const data = await qualityData<{ tasks: Task[]; counts: Count[] }>(
        'status'
      )
      const byChannel = new Map<number, Group>()
      for (const item of [...(data.tasks || []), ...(data.counts || [])]) {
        const row = byChannel.get(item.channel_id) || { tasks: [], counts: [] }
        if ('lease' in item) row.tasks.push(item)
        else row.counts.push(item)
        byChannel.set(item.channel_id, row)
      }
      return byChannel
    },
  })
}

function previewURL(source?: string) {
  if (!source) return undefined
  const svg = source.replace(
    /^<svg\b([^>]*)>/i,
    (tag: string, attrs: string) =>
      /\sxmlns\s*=/.test(attrs)
        ? tag
        : `<svg xmlns="http://www.w3.org/2000/svg"${attrs}>`
  )
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function QualityResult({
  id,
  row = { tasks: [], counts: [] },
  compact = false,
}: {
  id: number
  row?: Group
  compact?: boolean
}) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const locale = toIntlLocale(i18n.language)
  const user = useAuthStore((s) => s.auth.user)
  const canTest = hasPermission(
    user,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.SENSITIVE_WRITE
  )
  const canReadResults = hasPermission(
    user,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.READ
  )
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState(0)
  const runs = [...(row?.counts || [])].sort((a, b) => b.latest - a.latest)
  const latest = runs[0]?.latest
  const thumbnail = useQuery({
    queryKey: ['quality-detail', latest],
    queryFn: () => qualityData<Run>(`runs/${latest}`),
    enabled: !!latest && canReadResults,
    staleTime: Infinity,
    gcTime: 0,
  })
  const runId = selected || latest
  const detail = useQuery({
    queryKey: ['quality-detail', runId],
    queryFn: () => qualityData<Run>(`runs/${runId}`),
    enabled: open && !!runId,
    gcTime: 0,
  })
  const manual = useMutation({
    mutationFn: async () => {
      const { data } = await api.post(`/api/channel/quality/test/${id}`)
      requireServerSuccess(data)
    },
    onSuccess: () => toast.success(t('Quality test queued')),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ['quality-results', user?.id],
      }),
  })
  if (!canReadResults) {
    return <Badge className='px-1.5 font-normal'>{t('Not tested')}</Badge>
  }
  const blockedGroups = [
    ...new Set(row.tasks.flatMap((task) => task.blocked_groups || [])),
  ]
  const degraded = row.tasks.some(
    (item) => item.awaiting_recovery || item.blocked
  )
  const now = Date.now() / 1000
  const total = (state: string) =>
    runs.filter((r) => r.status === state).reduce((n, r) => n + r.count, 0)
  const names: Record<string, string> = {
    wheels: t('Two wheels'),
    pedals: t('Feet on pedals'),
    profile: t('Consistent side view'),
    pouch: t('Pelican beak'),
  }
  function resultName(status: string) {
    switch (status) {
      case 'degraded':
        return t('Quality degraded')
      case 'pass':
        return t('No degradation')
      case 'self_review_error':
        return t('Self-assessment missing or invalid')
      case 'candy_error':
        return t('Candy answer missing or invalid')
      case 'judge_error':
        return t('Judge request failed')
      case 'unreviewed':
        return t('Tested · not reviewed')
      default:
        return t('Generation failed')
    }
  }
  function assessmentName(run: Run) {
    switch (run.reference_level) {
      case 1:
        return t('Level 1 · No degradation (baseline)')
      case 2:
        return t('Level 2 · Mild degradation')
      case 3:
        return t('Level 3 · Moderate degradation')
      case 4:
        return t('Level 4 · Severe degradation')
      default:
        return undefined
    }
  }
  function channelStatus() {
    if (degraded) return t('Quality degraded: yes · awaiting retest')
    if (row.tasks.some((task) => task.lease > now)) return t('Running')
    if (row.tasks.some((task) => task.next_due <= now)) return t('Queued')
    const error = row.tasks.find((task) => task.last_status.endsWith('_error'))
    if (error) return resultName(error.last_status)
    if (row.tasks.some((task) => task.last_status === 'unreviewed')) {
      return t('Tested · not reviewed')
    }
    return runs.length ? resultName(runs[0].status) : t('Not tested')
  }
  const status = channelStatus()
  let shortStatus = status
  if (degraded) shortStatus = t('Quality degraded')
  else if (status === t('No degradation')) shortStatus = t('Passed')
  else if (
    row.tasks.some((task) => task.last_status.endsWith('_error')) &&
    !row.tasks.some((task) => task.lease > now || task.next_due <= now)
  ) {
    shortStatus = t('Test failed')
  }
  function nextTestLabel(task: Task) {
    if (task.lease > now) return t('Running')
    if (task.next_due <= now) return t('Queued')
    return t('Next test: {{time}}', {
      time: new Date(task.next_due * 1000).toLocaleString(locale),
    })
  }
  const gradeLabels: Record<string, string> = {
    pass: t('Passed'),
    marginal: t('Marginal'),
    fail: t('Failed'),
  }
  const countsLabel = t('48 h · degraded {{bad}} · passed {{good}}', {
    bad: total('degraded'),
    good: total('pass'),
  })
  let restrictions = degraded ? t('Monitoring only') : ''
  if (blockedGroups.length > 0) {
    restrictions = t('Temporarily blocked groups: {{groups}}', {
      groups: blockedGroups.join(', '),
    })
  }
  let statusVariant: 'default' | 'success' | 'destructive' | 'info' = 'default'
  if (shortStatus === t('Passed')) statusVariant = 'success'
  if (shortStatus === t('Queued') || shortStatus === t('Running')) {
    statusVariant = 'info'
  }
  if (
    degraded ||
    shortStatus === t('Quality degraded') ||
    shortStatus === t('Test failed') ||
    shortStatus === t('Generation failed')
  ) {
    statusVariant = 'destructive'
  }
  const run = detail.data
  const svg = previewURL(run?.svg)
  const thumb = previewURL(thumbnail.data?.svg)
  function failureReason(reason: string) {
    switch (reason) {
      case 'review_missing_metadata':
        return t('The SVG has no self-assessment.')
      case 'review_duplicate_metadata':
        return t('The SVG contains more than one self-assessment.')
      case 'review_invalid_json':
        return t('Invalid JSON format')
      case 'review_unexpected_criteria':
        return t('The self-assessment contains unexpected criteria.')
    }
    const match =
      /^review_(missing_criterion|invalid_grade|invalid_evidence)_(wheels|pedals|profile|pouch)$/.exec(
        reason
      )
    if (!match) return reason
    const criterion = names[match[2]]
    if (match[1] === 'missing_criterion') {
      return t('Missing score for {{criterion}}.', { criterion })
    }
    if (match[1] === 'invalid_grade') {
      return t('Invalid grade for {{criterion}}.', { criterion })
    }
    return t('Missing or invalid evidence for {{criterion}}.', { criterion })
  }
  return (
    <div
      data-table-text='secondary'
      className={
        compact
          ? 'grid min-w-0 justify-items-center gap-0.5 text-center text-xs'
          : 'grid min-w-0 gap-1 text-left text-xs leading-tight whitespace-normal'
      }
    >
      <div
        className={
          compact
            ? 'flex max-w-full min-w-0 items-center justify-center gap-1.5'
            : 'flex items-center justify-between gap-2'
        }
      >
        <div className='grid min-w-0 justify-items-start gap-1 [overflow-wrap:anywhere]'>
          <Button
            size='sm'
            variant={compact ? 'ghost' : 'outline'}
            className={
              compact
                ? 'h-6 max-w-full min-w-0 px-0 text-xs hover:bg-transparent'
                : 'h-auto max-w-full justify-start px-2 py-0.5 text-left text-xs whitespace-normal'
            }
            title={[status, restrictions].filter(Boolean).join(' · ')}
            onClick={() => {
              setSelected(0)
              setOpen(true)
            }}
          >
            {compact ? (
              <Badge
                variant={statusVariant}
                className='max-w-full px-1.5 hover:brightness-95'
              >
                <span className='truncate'>{shortStatus}</span>
              </Badge>
            ) : (
              status
            )}
          </Button>
          {!compact && thumbnail.data && (
            <CandyResult candy={thumbnail.data.candy} />
          )}
        </div>
        {thumb && (
          <button
            type='button'
            className='bg-muted/40 shrink-0 overflow-hidden rounded border'
            aria-label={t('SVG preview')}
            onClick={() => {
              setSelected(0)
              setOpen(true)
            }}
          >
            <img
              loading='lazy'
              src={thumb}
              alt=''
              className={
                compact ? 'h-6 w-9 object-contain' : 'h-9 w-16 object-contain'
              }
            />
          </button>
        )}
      </div>
      {!compact && restrictions && (
        <span className='text-muted-foreground break-words'>
          {restrictions}
        </span>
      )}
      {compact ? (
        <span
          className='text-muted-foreground max-w-full truncate text-[11px] tabular-nums'
          title={countsLabel}
          aria-label={countsLabel}
        >
          <span aria-hidden>
            {t('48h · {{good}} passed · {{bad}} degraded', {
              good: total('pass'),
              bad: total('degraded'),
            })}
          </span>
        </span>
      ) : (
        <span className='text-muted-foreground whitespace-normal'>
          {countsLabel}
        </span>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='max-h-[90dvh] overflow-y-auto'>
          <DialogHeader>
            <DialogTitle>
              #{id} · {t('Quality tests')}
            </DialogTitle>
            <DialogDescription>
              {[status, restrictions, countsLabel].filter(Boolean).join(' · ')}
            </DialogDescription>
          </DialogHeader>
          <CapabilityChecks channelId={id} canTest={canTest} />
          <div className='grid gap-1'>
            {row.tasks.map((task) => (
              <div
                key={task.id}
                className='flex flex-wrap justify-between gap-1 text-sm'
              >
                <span className='break-all'>{task.model}</span>
                <span>{nextTestLabel(task)}</span>
              </div>
            ))}
          </div>
          {canTest && row.tasks.length > 0 && (
            <Button
              tone='violet'
              variant='outline'
              disabled={
                manual.isPending || row.tasks.every((task) => task.lease > now)
              }
              onClick={() => manual.mutate()}
            >
              {t('Run quality test')}
            </Button>
          )}
          {runs.length > 0 && (
            <div className='flex flex-wrap gap-1'>
              {runs.map((r) => (
                <Button
                  key={r.latest}
                  size='sm'
                  variant={r.latest === runId ? 'secondary' : 'ghost'}
                  className='max-w-full break-all whitespace-normal'
                  onClick={() => setSelected(r.latest)}
                >
                  {r.model} · {resultName(r.status)} ×{r.count}
                </Button>
              ))}
            </div>
          )}
          {detail.isError && <p role='alert'>{t('Failed to load data')}</p>}
          {run && (
            <section className='space-y-2 text-sm'>
              <p>
                {new Date(run.recorded * 1000).toLocaleString(locale)} ·{' '}
                {resultName(run.status)}
              </p>
              <p>
                <CandyResult candy={run.candy} />
              </p>
              {run.failure_reason && (
                <p className='break-words'>
                  {t('Failure reason')} · {failureReason(run.failure_reason)}
                  {typeof run.duration_ms === 'number' && (
                    <>
                      {' '}
                      ·{' '}
                      {new Intl.NumberFormat(locale, {
                        style: 'unit',
                        unit: 'second',
                        maximumFractionDigits: 2,
                      }).format(run.duration_ms / 1000)}
                    </>
                  )}
                </p>
              )}
              {svg && (
                <img
                  src={svg}
                  alt={t('SVG preview')}
                  className='max-h-64 w-full rounded-md border object-contain'
                />
              )}
              {run.criteria && (
                <>
                  <b>{t('Source-based evaluation')}</b>
                  {run.reference_level && <p>{assessmentName(run)}</p>}
                  <dl>
                    {Object.keys(names).map((key) => {
                      const c = run.criteria?.[key]
                      if (!c) return null
                      return (
                        <div key={key} className='my-2'>
                          <dt className='font-medium'>
                            {names[key]} · {gradeLabels[c.grade]}
                          </dt>
                          <dd className='text-muted-foreground break-words'>
                            {c.evidence}
                          </dd>
                        </div>
                      )
                    })}
                  </dl>
                </>
              )}
            </section>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
