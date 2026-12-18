import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { MultiSelect } from '@/components/multi-select'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  SecureVerificationDialog,
  useSecureVerification,
} from '@/features/auth/secure-verification'
import { api } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'

import {
  auditRequest,
  getAuditConfig,
  getAuditEvents,
  probeAuditNode,
  saveAuditConfig,
} from './api'
import {
  RiskOverview,
  RiskSettings,
  AuditFailure,
  type AuditRuntime,
} from './risk-control'
import { RiskRecords } from './risk-records'
import {
  MODERATION_CATEGORIES,
  CATEGORY_LABELS,
  MODE_LABELS,
  PROMPT_SCANNERS,
  SCANNER_LABELS,
  type AuditConfig,
  type AuditEvent,
  type AuditModule,
  type AuditNode,
} from './types'

const inputClass = 'w-full rounded-md border bg-background px-3 py-2 text-sm'
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className='grid gap-2 text-sm'>
      <span className='font-medium'>{label}</span>
      {children}
    </label>
  )
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='bg-card space-y-4 rounded-xl border p-5'>
      <h2 className='text-lg font-semibold'>{title}</h2>
      {children}
    </section>
  )
}

type StructuredAuditResult = {
  decision?: string
  risk_level?: string
  action?: string
  safety?: string
  matched_keyword?: string
  categories?: string[]
  scores?: Record<string, number | null>
  engine?: string
  model?: string
  latency_ms?: number
  chunks?: number
  skipped_images?: number
}

function AuditResultDetails({ value }: { value: string }) {
  const { t } = useTranslation()
  let result: StructuredAuditResult | null = null
  try {
    result = JSON.parse(value) as StructuredAuditResult
  } catch {
    /* Legacy records can contain unstructured data. */
  }
  if (!result) {
    return <pre className='audit-result-raw'>{value}</pre>
  }
  const categories = result.categories ?? []
  const scores = Object.entries(result.scores ?? {}).sort(
    (a, b) => (b[1] ?? -1) - (a[1] ?? -1)
  )
  return (
    <div className='audit-result-view'>
      <div className='audit-result-summary'>
        {Object.entries({
          'Audit decision':
            MODE_LABELS[result.decision ?? 'unknown'] ?? result.decision,
          'Risk level':
            MODE_LABELS[result.risk_level ?? 'unknown'] ?? result.risk_level,
          'Audit action': result.action || 'Unknown',
          'Audit engine': result.engine || '—',
          'Audit model': result.model || '—',
          'Latency milliseconds': `${result.latency_ms ?? 0} ms`,
          'Text chunks': result.chunks ?? 0,
          'Skipped images': result.skipped_images ?? 0,
        }).map(([title, content]) => (
          <div key={title}>
            <span>{t(title)}</span>
            <strong>{t(String(content ?? '—'))}</strong>
          </div>
        ))}
      </div>
      {result.matched_keyword && (
        <div className='audit-result-hit'>
          <span>{t('Matched keyword')}</span>
          <strong>{result.matched_keyword}</strong>
        </div>
      )}
      <div>
        <h4>{t('Risk categories and scores')}</h4>
        {scores.length ? (
          <div className='audit-score-list'>
            {scores.map(([category, score]) => (
              <div
                key={category}
                className={categories.includes(category) ? 'is-hit' : ''}
              >
                <span>
                  {t(
                    CATEGORY_LABELS[category] ??
                      SCANNER_LABELS[category] ??
                      category
                  )}
                </span>
                <strong>
                  {typeof score === 'number' && Number.isFinite(score)
                    ? `${(score * 100).toFixed(1)}%`
                    : t('Unavailable')}
                </strong>
              </div>
            ))}
          </div>
        ) : (
          <p className='text-muted-foreground text-sm'>
            {categories.length
              ? categories
                  .map((category) =>
                    t(
                      CATEGORY_LABELS[category] ??
                        SCANNER_LABELS[category] ??
                        category
                    )
                  )
                  .join(', ')
              : t('No risk categories')}
          </p>
        )}
      </div>
      <details>
        <summary>{t('Raw audit result')}</summary>
        <pre className='audit-result-raw'>
          {JSON.stringify(result, null, 2)}
        </pre>
      </details>
    </div>
  )
}
const splitList = (value: string) =>
  value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean)

export function ContentRiskControl() {
  return <AuditPage key='risk-control' module='risk-control' />
}
export function PromptAudit() {
  return <AuditPage key='prompt-audit' module='prompt-audit' />
}

function AuditPage({ module }: { module: AuditModule }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const verification = useSecureVerification()
  const prompt = module === 'prompt-audit'
  const configQuery = useQuery({
    queryKey: ['security-audit', module, 'config'],
    queryFn: () => getAuditConfig(module),
  })
  const groupOptionsQuery = useQuery({
    queryKey: ['security-audit', 'group-options'],
    queryFn: async () => {
      const response = await api.get('/api/group/')
      return (response.data?.data ?? []) as string[]
    },
    enabled: prompt,
  })
  const runtime = useQuery({
    queryKey: ['security-audit', module, 'runtime'],
    queryFn: () => auditRequest<AuditRuntime>(module, 'runtime'),
    refetchInterval: 10000,
  })
  const [draft, setDraft] = useState<AuditConfig | null>(null)
  const [listInputs, setListInputs] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [probing, setProbing] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [filterDraft, setFilterDraft] = useState<Record<string, string>>({})
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [detail, setDetail] = useState<AuditEvent | null>(null)
  const [selected, setSelected] = useState<number[]>([])
  const [pendingDelete, setPendingDelete] = useState<number[]>([])
  const [deletePreview, setDeletePreview] = useState<{
    count: number
    token: string
    expires_at: number
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [blockingConfirm, setBlockingConfirm] = useState(false)
  const events = useQuery({
    queryKey: ['security-audit', module, 'events', filters, page, pageSize],
    queryFn: () => getAuditEvents(module, filters, page, pageSize),
  })
  const config = draft ?? configQuery.data
  const update = <K extends keyof AuditConfig>(
    key: K,
    value: AuditConfig[K]
  ) => {
    if (config) setDraft({ ...config, [key]: value })
  }
  const updateNode = (id: string, value: Partial<AuditNode>) => {
    if (config) {
      update(
        'endpoints',
        config.endpoints.map((node) =>
          node.id === id ? { ...node, ...value } : node
        )
      )
    }
  }
  const refreshEvents = () =>
    client.invalidateQueries({ queryKey: ['security-audit', module] })
  const label = (value: string) => t(MODE_LABELS[value] ?? value)
  const checkbox = (key: keyof AuditConfig, title: string) => (
    <label className='flex items-center gap-2 text-sm'>
      <input
        type='checkbox'
        checked={Boolean(config?.[key])}
        onChange={(event) => update(key, event.target.checked)}
      />
      {t(title)}
    </label>
  )
  const numberField = (
    key: keyof AuditConfig,
    title: string,
    min: number,
    max: number,
    step = 1
  ) => (
    <Field label={t(title)}>
      <input
        className={inputClass}
        type='number'
        min={min}
        max={max}
        step={step}
        required
        value={Number(config?.[key] ?? 0)}
        onChange={(event) => update(key, event.target.valueAsNumber)}
      />
    </Field>
  )
  const selectField = (
    key: keyof AuditConfig,
    title: string,
    values: string[]
  ) => (
    <Field label={t(title)}>
      <select
        className={inputClass}
        value={String(config?.[key] ?? '')}
        onChange={(event) => update(key, event.target.value)}
      >
        {values.map((value) => (
          <option key={value} value={value}>
            {label(value)}
          </option>
        ))}
      </select>
    </Field>
  )
  if (configQuery.isError) {
    return (
      <div className='p-6'>
        <p>{t('Unable to load audit configuration')}</p>
        <Button onClick={() => void configQuery.refetch()}>{t('Retry')}</Button>
      </div>
    )
  }
  if (!config) return <div className='p-6'>{t('Loading...')}</div>

  let defaultNodeModel =
    config.engine === 'typesafe' ? 'jev-latest' : 'omni-moderation-latest'
  if (prompt) defaultNodeModel = 'sileader/qwen3guard:0.6b'

  const save = async (override?: AuditConfig): Promise<boolean> => {
    setSaving(true)
    try {
      const submitted = { ...(override ?? config) }
      for (const key of ['groups', 'models', 'blocked_keywords'] as const) {
        if (listInputs[key] !== undefined) {
          submitted[key] = splitList(listInputs[key])
        }
      }
      if (listInputs.allow_user_ids !== undefined) {
        submitted.allow_user_ids = splitList(listInputs.allow_user_ids).map(
          Number
        )
      }
      const saved = await saveAuditConfig(module, submitted)
      // Never place freshly entered node credentials in the query cache.
      client.setQueryData(['security-audit', module, 'config'], saved)
      setDraft(null)
      setListInputs({})
      toast.success(t('Audit configuration saved'))
      void refreshEvents()
      return true
    } catch (error) {
      handleServerError(error)
      return false
    } finally {
      setSaving(false)
    }
  }
  const probe = async (node: AuditNode) => {
    setProbing(node.id)
    try {
      const result = await probeAuditNode(module, node, config.engine)
      toast.success(
        `${t('Audit node test succeeded')}: ${label(result.decision)} (${result.latency_ms} ms)`
      )
    } catch (error) {
      handleServerError(error)
    } finally {
      setProbing(null)
    }
  }
  const openDetail = async (id: number) => {
    setBusy(true)
    try {
      setDetail(await auditRequest<AuditEvent>(module, `events/${id}`))
    } catch (error) {
      handleServerError(error)
    } finally {
      setBusy(false)
    }
  }
  const deleteEvents = async () => {
    setBusy(true)
    try {
      await auditRequest(module, 'events/batch-delete', 'post', {
        ids: pendingDelete,
      })
      setPendingDelete([])
      setSelected([])
      setDetail(null)
      void refreshEvents()
    } catch (error) {
      handleServerError(error)
    } finally {
      setBusy(false)
    }
  }
  const enableUser = async (id: number) => {
    setBusy(true)
    try {
      const proof = await verification.requestVerification({
        scope: 'admin.user.manage',
        context: { user_id: id, action: 'enable' },
      })
      if (!proof) return
      await auditRequest(
        module,
        `users/${id}/unban`,
        'post',
        undefined,
        proof.proof_token
      )
      toast.success(t('User enabled'))
      setDetail(null)
      void refreshEvents()
    } catch (error) {
      handleServerError(error)
    } finally {
      setBusy(false)
    }
  }
  const previewFilterDelete = async () => {
    setBusy(true)
    try {
      setDeletePreview(
        await auditRequest(module, 'events/preview-delete', 'post', { filters })
      )
    } catch (error) {
      handleServerError(error)
    } finally {
      setBusy(false)
    }
  }
  const deleteByFilter = async () => {
    if (!deletePreview) return
    setBusy(true)
    try {
      await auditRequest(module, 'events/filter-delete', 'post', {
        token: deletePreview.token,
      })
      setDeletePreview(null)
      setSelected([])
      setPage(1)
      void refreshEvents()
    } catch (error) {
      setDeletePreview(null)
      handleServerError(error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div
      className={`min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain${
        prompt ? ' prompt-workspace' : ' risk-workspace'
      }`}
      data-audit-scroll
    >
      <div className='w-full min-w-0 space-y-5 p-3 sm:p-5'>
        <SecureVerificationDialog {...verification.dialogProps} />
        {!prompt && (
          <RiskOverview
            config={configQuery.data ?? config}
            runtime={runtime.data}
            total={events.data?.total ?? 0}
            refresh={() => {
              void runtime.refetch()
              void events.refetch()
            }}
            settings={() => setSettingsOpen(true)}
          />
        )}
        {!prompt && settingsOpen && (
          <RiskSettings
            config={configQuery.data ?? config}
            runtime={runtime.data}
            saving={saving}
            onSave={save}
            onClose={() => setSettingsOpen(false)}
          />
        )}
        {!prompt && (
          <RiskRecords
            items={events.data?.items ?? []}
            config={configQuery.data ?? config}
            total={events.data?.total ?? 0}
            filters={filterDraft}
            page={page}
            pageSize={pageSize}
            loading={events.isFetching}
            failed={events.isError}
            onFilters={(value) => {
              setFilterDraft(value)
              const next = { ...value }
              for (const key of ['start_time', 'end_time']) {
                if (next[key]) {
                  next[key] = String(
                    Math.floor(new Date(next[key]).getTime() / 1000)
                  )
                }
              }
              setFilters(next)
              setPage(1)
              setSelected([])
            }}
            onPage={setPage}
            onPageSize={(value) => {
              setPageSize(value)
              setPage(1)
            }}
            onDetail={(id) => void openDetail(id)}
            onRefresh={() => void events.refetch()}
          />
        )}
        {prompt && (
          <>
            <header className='prompt-header'>
              <p className='text-muted-foreground text-sm'>
                {t('Security audit')}
              </p>
              <h1 className='text-xl font-semibold tracking-tight sm:text-[23px] sm:leading-8'>
                {t(prompt ? 'Prompt audit' : 'Content risk control')}
              </h1>
              <p className='text-muted-foreground mt-2 text-sm'>
                {t(
                  prompt
                    ? 'Audit prompts with Qwen3Guard. Blocking mode checks before billing and forwarding.'
                    : 'Moderate requests using keywords or OpenAI and TypeSafe audit nodes.'
                )}
              </p>
              <p className='prompt-version'>
                {t('Configuration version')}: {config.config_version}
              </p>
            </header>
            <Tabs defaultValue='events' className='prompt-tabs'>
              <TabsList
                aria-label={t('Security audit')}
                className='prompt-tablist'
              >
                <TabsTrigger value='events'>{t('Audit events')}</TabsTrigger>
                <TabsTrigger value='config'>
                  {t('Audit configuration')}
                </TabsTrigger>
              </TabsList>
              <TabsContent
                value='config'
                keepMounted
                className='prompt-panel space-y-6'
              >
                <Section title={t('Audit runtime')}>
                  <div className='grid grid-cols-2 gap-3 md:grid-cols-6'>
                    {Object.entries({
                      queued: 'Queued',
                      processing: 'Processing',
                      events: 'Audit events',
                      blocked: 'Blocked',
                      errors: 'Audit errors',
                      dropped: 'Dropped jobs',
                    }).map(([key, title]) => (
                      <div key={key} className='bg-muted rounded-lg p-3'>
                        <div className='text-muted-foreground text-xs'>
                          {t(title)}
                        </div>
                        <div className='mt-1 text-xl font-semibold'>
                          {String(runtime.data?.[key] ?? '—')}
                        </div>
                      </div>
                    ))}
                  </div>
                  {Boolean(runtime.data?.last_error) && (
                    <p role='alert' className='text-destructive'>
                      {t('Audit configuration reload failed')}
                    </p>
                  )}
                </Section>
                <form
                  className='space-y-6'
                  onSubmit={(event) => {
                    event.preventDefault()
                    void save()
                  }}
                >
                  <Section title={t('Audit policy')}>
                    <div className='flex flex-wrap gap-6'>
                      {checkbox('enabled', 'Enable audit')}
                      {checkbox('store_pass_events', 'Store passed events')}
                      {prompt &&
                        checkbox(
                          'blocking_latest_turn_only',
                          'Blocking checks latest user turn and preceding assistant'
                        )}
                    </div>
                    <div className='grid gap-4 md:grid-cols-3'>
                      <Field label={t('Audit mode')}>
                        <select
                          className={inputClass}
                          value={config.mode}
                          onChange={(event) => {
                            if (
                              event.target.value === 'blocking' &&
                              config.mode !== 'blocking'
                            ) {
                              setBlockingConfirm(true)
                            } else {
                              update('mode', event.target.value)
                            }
                          }}
                        >
                          {['off', 'async_audit', 'blocking'].map((value) => (
                            <option key={value} value={value}>
                              {t(MODE_LABELS[value])}
                            </option>
                          ))}
                        </select>
                      </Field>
                      {!prompt && (
                        <Field label={t('Audit engine')}>
                          <select
                            className={inputClass}
                            value={config.engine}
                            onChange={(event) =>
                              update('engine', event.target.value)
                            }
                          >
                            <option value='openai'>OpenAI Moderation</option>
                            <option value='typesafe'>TypeSafe</option>
                          </select>
                        </Field>
                      )}
                      {numberField(
                        'hit_retention_days',
                        'Hit retention days',
                        1,
                        3650
                      )}
                      {numberField(
                        'pass_retention_days',
                        'Pass retention days',
                        1,
                        3650
                      )}
                    </div>
                    {prompt && (
                      <div className='grid gap-3 md:grid-cols-3'>
                        {PROMPT_SCANNERS.map((scanner) => (
                          <label
                            key={scanner}
                            className='flex items-center gap-2 text-sm'
                          >
                            <input
                              type='checkbox'
                              checked={config.scanners.includes(scanner)}
                              onChange={(event) =>
                                update(
                                  'scanners',
                                  event.target.checked
                                    ? [...config.scanners, scanner]
                                    : config.scanners.filter(
                                        (item) => item !== scanner
                                      )
                                )
                              }
                            />
                            {t(SCANNER_LABELS[scanner])}
                          </label>
                        ))}
                      </div>
                    )}
                    {!prompt && (
                      <>
                        <div className='grid gap-4 md:grid-cols-3'>
                          {selectField(
                            'keyword_blocking_mode',
                            'Keyword policy',
                            ['keyword_only', 'keyword_and_api', 'api_only']
                          )}
                          {numberField(
                            'sample_rate',
                            'Asynchronous sample rate',
                            0,
                            1,
                            0.01
                          )}
                          {numberField(
                            'block_status',
                            'Blocking HTTP status',
                            400,
                            499
                          )}
                        </div>
                        <Field label={t('Blocked keywords, one per line')}>
                          <textarea
                            className={inputClass}
                            rows={4}
                            value={
                              listInputs.blocked_keywords ??
                              config.blocked_keywords.join('\n')
                            }
                            onChange={(event) =>
                              setListInputs({
                                ...listInputs,
                                blocked_keywords: event.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label={t('Blocking message')}>
                          <input
                            className={inputClass}
                            maxLength={1000}
                            value={config.block_message}
                            onChange={(event) =>
                              update('block_message', event.target.value)
                            }
                          />
                        </Field>
                        {checkbox(
                          'pre_hash_check_enabled',
                          'Reuse blocked prompt hash results for the same configuration'
                        )}
                        <details>
                          <summary className='cursor-pointer text-sm font-medium'>
                            {t('Category thresholds')}
                          </summary>
                          <div className='mt-4 grid gap-4 md:grid-cols-3'>
                            {MODERATION_CATEGORIES.map((category) => (
                              <Field
                                key={category}
                                label={t(CATEGORY_LABELS[category])}
                              >
                                <input
                                  className={inputClass}
                                  type='number'
                                  min={0}
                                  max={1}
                                  step={0.01}
                                  required
                                  value={config.thresholds[category] ?? 0.5}
                                  onChange={(event) =>
                                    update('thresholds', {
                                      ...config.thresholds,
                                      [category]: event.target.valueAsNumber,
                                    })
                                  }
                                />
                              </Field>
                            ))}
                          </div>
                        </details>
                      </>
                    )}
                  </Section>
                  <Section title={t('Audit scope')}>
                    {checkbox('all_groups', 'Audit all groups')}
                    {!config.all_groups && (
                      <Field label={t('Group names, one per line')}>
                        <textarea
                          className={inputClass}
                          value={listInputs.groups ?? config.groups.join('\n')}
                          onChange={(event) =>
                            setListInputs({
                              ...listInputs,
                              groups: event.target.value,
                            })
                          }
                        />
                      </Field>
                    )}
                    <div className='grid gap-4 md:grid-cols-2'>
                      <Field
                        label={t('Allowlisted user IDs, separated by commas')}
                      >
                        <input
                          className={inputClass}
                          value={
                            listInputs.allow_user_ids ??
                            config.allow_user_ids.join(',')
                          }
                          onChange={(event) =>
                            setListInputs({
                              ...listInputs,
                              allow_user_ids: event.target.value,
                            })
                          }
                        />
                      </Field>
                      {selectField('model_filter', 'Model scope', [
                        'all',
                        'include',
                        'exclude',
                      ])}
                    </div>
                    {config.model_filter !== 'all' && (
                      <Field label={t('Model names, one per line')}>
                        <textarea
                          className={inputClass}
                          value={listInputs.models ?? config.models.join('\n')}
                          onChange={(event) =>
                            setListInputs({
                              ...listInputs,
                              models: event.target.value,
                            })
                          }
                        />
                      </Field>
                    )}
                    <Field
                      label={t('Restrict prompt audit to selected groups')}
                    >
                      <MultiSelect
                        options={(groupOptionsQuery.data ?? []).map(
                          (group) => ({
                            value: group,
                            label: group,
                          })
                        )}
                        selected={config.model_groups ?? []}
                        onChange={(groups) => update('model_groups', groups)}
                        placeholder={t('Select groups')}
                      />
                    </Field>
                    <Field label={t('Additional charge for violations (USD)')}>
                      <input
                        className={inputClass}
                        type='number'
                        min={0}
                        max={1000000}
                        step={0.01}
                        value={config.violation_extra_amount ?? 0}
                        onChange={(event) =>
                          update(
                            'violation_extra_amount',
                            event.target.valueAsNumber || 0
                          )
                        }
                      />
                      <span className='text-muted-foreground text-xs'>
                        {t(
                          'Charged only when blocking mode rejects a request; the selected group multiplier applies.'
                        )}
                      </span>
                    </Field>
                    <div className='grid gap-4 md:grid-cols-3'>
                      {numberField('worker_count', 'Audit workers', 1, 32)}
                      {numberField(
                        'queue_capacity',
                        'Queue capacity',
                        1,
                        100000
                      )}
                      {numberField('retry_count', 'Asynchronous retries', 0, 5)}
                    </div>
                  </Section>
                  <Section title={t('Audit nodes')}>
                    <p className='text-muted-foreground text-sm'>
                      {t(
                        'Nodes run in order with failover. Leave the API key blank to keep the saved key.'
                      )}
                    </p>
                    <div className='flex flex-wrap gap-2'>
                      <Button
                        tone='success'
                        type='button'
                        variant='outline'
                        disabled={!config.endpoints.length}
                        onClick={() =>
                          update(
                            'endpoints',
                            config.endpoints.map((node) => ({
                              ...node,
                              enabled: true,
                            }))
                          )
                        }
                      >
                        {t('Enable all nodes')}
                      </Button>
                      <Button
                        tone='warning'
                        type='button'
                        variant='outline'
                        disabled={!config.endpoints.length}
                        onClick={() =>
                          update(
                            'endpoints',
                            config.endpoints.map((node) => ({
                              ...node,
                              enabled: false,
                            }))
                          )
                        }
                      >
                        {t('Disable all nodes')}
                      </Button>
                    </div>
                    {config.endpoints.map((node, index) => (
                      <div
                        key={node.id}
                        className='space-y-4 rounded-lg border p-4'
                      >
                        <div className='flex flex-wrap items-center justify-between gap-3'>
                          <label className='flex items-center gap-2'>
                            <input
                              type='checkbox'
                              checked={node.enabled}
                              onChange={(event) =>
                                updateNode(node.id, {
                                  enabled: event.target.checked,
                                })
                              }
                            />
                            {t('Enable node')} {index + 1}
                          </label>
                          <div className='flex gap-2'>
                            <Button
                              tone='violet'
                              type='button'
                              variant='outline'
                              disabled={probing !== null}
                              onClick={() => void probe(node)}
                            >
                              {t('Test node')}
                            </Button>
                            <Button
                              type='button'
                              variant='outline'
                              disabled={index === 0}
                              onClick={() => {
                                const nodes = [...config.endpoints]
                                ;[nodes[index - 1], nodes[index]] = [
                                  nodes[index],
                                  nodes[index - 1],
                                ]
                                update('endpoints', nodes)
                              }}
                            >
                              {t('Move up')}
                            </Button>
                            <Button
                              type='button'
                              variant='outline'
                              disabled={index === config.endpoints.length - 1}
                              onClick={() => {
                                const nodes = [...config.endpoints]
                                ;[nodes[index + 1], nodes[index]] = [
                                  nodes[index],
                                  nodes[index + 1],
                                ]
                                update('endpoints', nodes)
                              }}
                            >
                              {t('Move down')}
                            </Button>
                            <Button
                              tone='danger'
                              type='button'
                              variant='outline'
                              onClick={() =>
                                update(
                                  'endpoints',
                                  config.endpoints.filter(
                                    (item) => item.id !== node.id
                                  )
                                )
                              }
                            >
                              {t('Remove')}
                            </Button>
                          </div>
                        </div>
                        <div className='grid gap-4 md:grid-cols-2'>
                          <Field label={t('Node name')}>
                            <input
                              className={inputClass}
                              required
                              maxLength={100}
                              value={node.name}
                              onChange={(event) =>
                                updateNode(node.id, {
                                  name: event.target.value,
                                })
                              }
                            />
                          </Field>
                          <Field label={t('Node base URL')}>
                            <input
                              className={inputClass}
                              type='url'
                              required
                              value={node.base_url}
                              onChange={(event) =>
                                updateNode(node.id, {
                                  base_url: event.target.value,
                                })
                              }
                            />
                          </Field>
                          <Field label={t('Audit model')}>
                            <input
                              className={inputClass}
                              required
                              value={node.model}
                              onChange={(event) =>
                                updateNode(node.id, {
                                  model: event.target.value,
                                })
                              }
                            />
                          </Field>
                          <Field label={t('Node API key')}>
                            <input
                              className={inputClass}
                              type='password'
                              autoComplete='new-password'
                              value={node.token ?? ''}
                              placeholder={label(node.token_status)}
                              onChange={(event) =>
                                updateNode(node.id, {
                                  token: event.target.value,
                                  clear_token: false,
                                })
                              }
                            />
                          </Field>
                          <Field label={t('Timeout milliseconds')}>
                            <input
                              className={inputClass}
                              type='number'
                              required
                              min={100}
                              max={30000}
                              value={node.timeout_ms}
                              onChange={(event) =>
                                updateNode(node.id, {
                                  timeout_ms: event.target.valueAsNumber,
                                })
                              }
                            />
                          </Field>
                          <Field label={t('Characters per chunk')}>
                            <input
                              className={inputClass}
                              type='number'
                              required
                              min={128}
                              max={100000}
                              value={node.input_limit}
                              onChange={(event) =>
                                updateNode(node.id, {
                                  input_limit: event.target.valueAsNumber,
                                })
                              }
                            />
                          </Field>
                          <Field label={t('Node proxy URL')}>
                            <input
                              className={inputClass}
                              value={node.proxy}
                              onChange={(event) =>
                                updateNode(node.id, {
                                  proxy: event.target.value,
                                })
                              }
                            />
                          </Field>
                          <label className='flex items-center gap-2 text-sm'>
                            <input
                              type='checkbox'
                              checked={node.clear_token ?? false}
                              onChange={(event) =>
                                updateNode(node.id, {
                                  clear_token: event.target.checked,
                                  token: '',
                                })
                              }
                            />
                            {t('Clear saved API key')}
                          </label>
                        </div>
                      </div>
                    ))}
                    <Button
                      type='button'
                      variant='outline'
                      disabled={config.endpoints.length >= 32}
                      onClick={() =>
                        update('endpoints', [
                          ...config.endpoints,
                          {
                            id: crypto.randomUUID(),
                            name: `${t('Audit node')} ${config.endpoints.length + 1}`,
                            base_url: '',
                            model: defaultNodeModel,
                            token_status: 'missing',
                            has_token: false,
                            enabled: true,
                            timeout_ms: 10000,
                            input_limit: 16000,
                            proxy: '',
                          },
                        ])
                      }
                    >
                      {t('Add audit node')}
                    </Button>
                  </Section>
                  {!prompt && (
                    <Section title={t('Violation handling')}>
                      <div className='flex flex-wrap gap-6'>
                        {checkbox(
                          'auto_ban_enabled',
                          'Automatically ban users at threshold'
                        )}
                        {checkbox(
                          'email_on_hit',
                          'Email user on a moderation hit'
                        )}
                        {checkbox(
                          'cyber_policy_exclude_from_ban_count',
                          'Exclude Cyber policy events from ban count'
                        )}
                      </div>
                      <div className='grid gap-4 md:grid-cols-2'>
                        {numberField(
                          'ban_threshold',
                          'Violations before ban',
                          1,
                          1000
                        )}
                        {numberField(
                          'violation_window_hours',
                          'Violation window hours',
                          1,
                          8760
                        )}
                      </div>
                    </Section>
                  )}
                  <div className='prompt-savebar bg-background/95 sticky bottom-0 z-10 flex flex-wrap gap-3 rounded-lg border p-3 backdrop-blur'>
                    <Button type='submit' disabled={saving}>
                      {t('Save audit configuration')}
                    </Button>
                    <Button
                      type='button'
                      variant='outline'
                      disabled={saving}
                      onClick={() => {
                        setDraft(null)
                        setListInputs({})
                        void configQuery.refetch()
                      }}
                    >
                      {t('Reload')}
                    </Button>
                    <span className='text-muted-foreground self-center text-sm'>
                      {t('Configuration version')}: {config.config_version}
                    </span>
                  </div>
                </form>
              </TabsContent>
              <TabsContent value='events' keepMounted className='prompt-panel'>
                <Section title={t('Audit events')}>
                  {config.enabled && !config.store_pass_events && (
                    <p role='status' className='text-muted-foreground text-sm'>
                      {t(
                        'Passed events are not stored. Enable storage in audit configuration to view them.'
                      )}
                    </p>
                  )}
                  <div className='grid gap-3 md:grid-cols-4'>
                    {Object.entries({
                      user_id: 'User ID',
                      api_key_id: 'API key ID',
                      request_id: 'Request ID',
                      group: 'Group',
                      model: 'Model',
                      prompt_hash: 'Prompt hash',
                      endpoint: 'Request endpoint',
                      node_id: 'Audit node ID',
                      error_code: 'Error code',
                      search: 'Search user, API key or request ID',
                    }).map(([key, title]) => (
                      <Field key={key} label={t(title)}>
                        <input
                          className={inputClass}
                          value={filterDraft[key] ?? ''}
                          onChange={(event) =>
                            setFilterDraft({
                              ...filterDraft,
                              [key]: event.target.value,
                            })
                          }
                        />
                      </Field>
                    ))}
                    <Field label={t('Decision')}>
                      <select
                        className={inputClass}
                        value={filterDraft.decision ?? ''}
                        onChange={(event) =>
                          setFilterDraft({
                            ...filterDraft,
                            decision: event.target.value,
                          })
                        }
                      >
                        <option value=''>{t('All')}</option>
                        {['pass', 'flag', 'critical', 'error'].map((value) => (
                          <option key={value} value={value}>
                            {label(value)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t('Risk level')}>
                      <select
                        className={inputClass}
                        value={filterDraft.risk_level ?? ''}
                        onChange={(event) =>
                          setFilterDraft({
                            ...filterDraft,
                            risk_level: event.target.value,
                          })
                        }
                      >
                        <option value=''>{t('All')}</option>
                        {['low', 'medium', 'high', 'critical', 'unknown'].map(
                          (value) => (
                            <option key={value} value={value}>
                              {value === 'critical'
                                ? t('Critical risk')
                                : label(value)}
                            </option>
                          )
                        )}
                      </select>
                    </Field>
                    <Field label={t('Filter by audit mode')}>
                      <select
                        className={inputClass}
                        value={filterDraft.mode ?? ''}
                        onChange={(event) =>
                          setFilterDraft({
                            ...filterDraft,
                            mode: event.target.value,
                          })
                        }
                      >
                        <option value=''>{t('All')}</option>
                        {(prompt
                          ? ['async_audit', 'blocking']
                          : ['observe', 'pre_block']
                        ).map((value) => (
                          <option key={value} value={value}>
                            {label(value)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {['start_time', 'end_time'].map((key) => (
                      <Field
                        key={key}
                        label={t(
                          key === 'start_time' ? 'Start time' : 'End time'
                        )}
                      >
                        <input
                          className={inputClass}
                          type='datetime-local'
                          value={filterDraft[key] ?? ''}
                          onChange={(event) =>
                            setFilterDraft({
                              ...filterDraft,
                              [key]: event.target.value,
                            })
                          }
                        />
                      </Field>
                    ))}
                  </div>
                  <div className='flex flex-wrap gap-2'>
                    <Button
                      onClick={() => {
                        const next = { ...filterDraft }
                        for (const key of ['start_time', 'end_time']) {
                          if (next[key]) {
                            next[key] = String(
                              Math.floor(new Date(next[key]).getTime() / 1000)
                            )
                          }
                        }
                        setFilters(next)
                        setPage(1)
                        setSelected([])
                      }}
                    >
                      {t('Filter')}
                    </Button>
                    <Button
                      variant='outline'
                      onClick={() => {
                        setFilters({})
                        setFilterDraft({})
                        setPage(1)
                        setSelected([])
                      }}
                    >
                      {t('Reset')}
                    </Button>
                    <Button
                      tone='danger'
                      variant='outline'
                      disabled={selected.length === 0 || busy}
                      onClick={() => setPendingDelete(selected)}
                    >
                      {t('Delete selected events')}
                    </Button>
                    <Button
                      variant='outline'
                      disabled={!events.data?.items.length}
                      onClick={() =>
                        setSelected(
                          events.data?.items.map((event) => event.id) ?? []
                        )
                      }
                    >
                      {t('Select current page')}
                    </Button>
                    <Button
                      variant='outline'
                      disabled={events.isFetching}
                      onClick={() => void events.refetch()}
                    >
                      {t('Reload')}
                    </Button>
                    <Button
                      variant='outline'
                      disabled={busy || !events.data?.total}
                      onClick={() => void previewFilterDelete()}
                    >
                      {t('Preview deletion by filter')}
                    </Button>
                  </div>
                  {events.isError && (
                    <p role='alert'>{t('Unable to load audit events')}</p>
                  )}
                  <div className='overflow-x-auto'>
                    <table className='w-full text-left text-sm'>
                      <thead>
                        <tr className='border-b'>
                          {[
                            'Select',
                            'Time',
                            'User',
                            'Group',
                            'API key ID',
                            'Model',
                            'Decision',
                            'Risk level',
                            'Request endpoint',
                            'Latency milliseconds',
                            'Request ID',
                            'Actions',
                          ].map((title) => (
                            <th key={title} className='p-3'>
                              {t(title)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {events.data?.items.map((event) => (
                          <tr key={event.id} className='border-b'>
                            <td className='p-3'>
                              <input
                                type='checkbox'
                                aria-label={`${t('Select event')} ${event.id}`}
                                checked={selected.includes(event.id)}
                                onChange={(change) =>
                                  setSelected(
                                    change.target.checked
                                      ? [...selected, event.id]
                                      : selected.filter((id) => id !== event.id)
                                  )
                                }
                              />
                            </td>
                            <td className='p-3 whitespace-nowrap'>
                              {new Date(
                                event.created_at * 1000
                              ).toLocaleString()}
                            </td>
                            <td className='p-3'>
                              {event.username || event.user_id}
                            </td>
                            <td className='p-3'>{event.group}</td>
                            <td className='p-3'>{event.api_key_id}</td>
                            <td className='p-3'>{event.model}</td>
                            <td className='p-3'>
                              {label(event.decision)}
                              {event.error_code && (
                                <p className='text-destructive text-xs'>
                                  {event.error_code}
                                </p>
                              )}
                            </td>
                            <td className='p-3'>
                              {event.risk_level === 'critical'
                                ? t('Critical risk')
                                : label(event.risk_level || 'unknown')}
                            </td>
                            <td className='p-3'>{event.endpoint}</td>
                            <td className='p-3'>{event.latency_ms}</td>
                            <td
                              className='max-w-48 truncate p-3'
                              title={event.request_id}
                            >
                              {event.request_id}
                            </td>
                            <td className='p-3'>
                              <Button
                                variant='outline'
                                size='sm'
                                disabled={busy}
                                onClick={() => void openDetail(event.id)}
                              >
                                {t('Details')}
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {events.data?.items.length === 0 && (
                      <p className='text-muted-foreground p-6 text-center'>
                        {t('No audit events')}
                      </p>
                    )}
                  </div>
                  <div className='flex flex-wrap items-center justify-between gap-3'>
                    <span>
                      {t('Total')}: {events.data?.total ?? 0}
                    </span>
                    <Field label={t('Events per page')}>
                      <select
                        className={inputClass}
                        value={pageSize}
                        onChange={(event) => {
                          setPageSize(Number(event.target.value))
                          setPage(1)
                          setSelected([])
                        }}
                      >
                        {[20, 50, 100].map((size) => (
                          <option key={size} value={size}>
                            {size}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <div className='flex items-center gap-3'>
                      <Button
                        variant='outline'
                        disabled={page <= 1}
                        onClick={() => {
                          setPage(page - 1)
                          setSelected([])
                        }}
                      >
                        {t('Previous')}
                      </Button>
                      <span>{page}</span>
                      <Button
                        variant='outline'
                        disabled={page * pageSize >= (events.data?.total ?? 0)}
                        onClick={() => {
                          setPage(page + 1)
                          setSelected([])
                        }}
                      >
                        {t('Next')}
                      </Button>
                    </div>
                  </div>
                </Section>
              </TabsContent>
            </Tabs>
          </>
        )}
        <Dialog
          open={detail !== null}
          onOpenChange={(open) => {
            if (!open) setDetail(null)
          }}
        >
          <DialogContent className='max-h-[85svh] overflow-y-auto sm:max-w-3xl'>
            <DialogTitle>{t('Audit event details')}</DialogTitle>
            {detail && (
              <>
                <dl className='grid grid-cols-2 gap-3 text-sm'>
                  {Object.entries({
                    'Request ID': detail.request_id,
                    'User ID': detail.user_id,
                    'API key ID': detail.api_key_id,
                    Group: detail.group,
                    Model: detail.model,
                    'Configuration version': detail.config_version,
                    'Prompt hash': detail.prompt_hash,
                    'Latency milliseconds': detail.latency_ms,
                    'Violation count': detail.violation_count,
                    Time: new Date(detail.created_at * 1000).toLocaleString(),
                    Decision: label(detail.decision),
                    'Risk level':
                      detail.risk_level === 'critical'
                        ? t('Critical risk')
                        : label(detail.risk_level || 'unknown'),
                    'Audit mode': label(detail.mode),
                    'Request endpoint': detail.endpoint,
                    'Audit node ID': detail.node_id,
                    'Audit action': t(detail.action),
                    'Error code': detail.error_code || '—',
                    'Automatically banned': detail.auto_banned
                      ? t('Yes')
                      : t('No'),
                    'Notification sent': detail.email_sent ? t('Yes') : t('No'),
                  }).map(([title, value]) => (
                    <div key={title}>
                      <dt className='text-muted-foreground'>{t(title)}</dt>
                      <dd className='break-all'>{value}</dd>
                    </div>
                  ))}
                </dl>
                {detail.error_code && (
                  <AuditFailure
                    code={detail.error_code}
                    status={(() => {
                      try {
                        return JSON.parse(detail.result).http_status
                      } catch {
                        return undefined
                      }
                    })()}
                  />
                )}
                <h3>{t('Audit result')}</h3>
                <AuditResultDetails value={detail.result} />
                <>
                  <h3>{t('Full prompt')}</h3>
                  <pre className='bg-muted max-h-96 overflow-auto rounded p-3 text-sm whitespace-pre-wrap'>
                    {detail.prompt_full || t('No stored prompt')}
                  </pre>
                </>
                <div className='flex gap-3'>
                  <Button
                    tone='danger'
                    variant='outline'
                    onClick={() => setPendingDelete([detail.id])}
                  >
                    {t('Delete event')}
                  </Button>
                  {detail.auto_banned && (
                    <Button
                      tone='success'
                      variant='outline'
                      disabled={busy}
                      onClick={() => void enableUser(detail.user_id)}
                    >
                      {t('Enable user')}
                    </Button>
                  )}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
        <Dialog open={blockingConfirm} onOpenChange={setBlockingConfirm}>
          <DialogContent>
            <DialogTitle>{t('Enable blocking audit?')}</DialogTitle>
            <p>
              {t(
                'Blocking audit checks prompts before billing and forwarding. Audit service failures will reject requests.'
              )}
            </p>
            <div className='flex justify-end gap-3'>
              <Button
                variant='outline'
                onClick={() => setBlockingConfirm(false)}
              >
                {t('Cancel')}
              </Button>
              <Button
                variant='warning'
                onClick={() => {
                  update('mode', 'blocking')
                  setBlockingConfirm(false)
                }}
              >
                {t('Enable blocking audit')}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
        <Dialog
          open={pendingDelete.length > 0}
          onOpenChange={(open) => {
            if (!open) setPendingDelete([])
          }}
        >
          <DialogContent>
            <DialogTitle>{t('Delete audit events?')}</DialogTitle>
            <p>
              {t(
                'Selected audit events and stored prompts will be permanently deleted.'
              )}
            </p>
            <div className='flex gap-2'>
              <Button
                variant='destructive'
                disabled={busy}
                onClick={() => void deleteEvents()}
              >
                {t('Delete')}
              </Button>
              <Button
                variant='outline'
                disabled={busy}
                onClick={() => setPendingDelete([])}
              >
                {t('Cancel')}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <Dialog
        open={deletePreview !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setDeletePreview(null)
        }}
      >
        <DialogContent>
          <DialogTitle>{t('Delete audit events?')}</DialogTitle>
          <p>
            {t('Matching events to delete')}: {deletePreview?.count ?? 0}
          </p>
          <p className='text-muted-foreground text-sm'>
            {t(
              'Only events in this preview will be deleted. New events are excluded. The preview expires after five minutes.'
            )}
          </p>
          <p>
            {t(
              'Selected audit events and stored prompts will be permanently deleted.'
            )}
          </p>
          <div className='flex gap-2'>
            <Button
              variant='destructive'
              disabled={
                busy ||
                !deletePreview?.count ||
                deletePreview.expires_at <= Date.now() / 1000
              }
              onClick={() => void deleteByFilter()}
            >
              {t('Delete')}
            </Button>
            <Button
              variant='outline'
              disabled={busy}
              onClick={() => setDeletePreview(null)}
            >
              {t('Cancel')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
