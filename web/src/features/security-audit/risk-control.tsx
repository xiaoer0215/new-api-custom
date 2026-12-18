import { Activity, KeyRound, ListChecks, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { probeAuditNode } from './api'
import {
  CATEGORY_LABELS,
  MODERATION_CATEGORIES,
  MODE_LABELS,
  type AuditConfig,
  type AuditNode,
} from './types'

import './risk-control.css'

export interface NodeRuntime {
  id: string
  active: number
  total: number
  failed: number
  latency_ms: number
  average_ms: number
  http_status: number
  error_code: string
}
export interface AuditRuntime {
  [key: string]: unknown
  nodes?: NodeRuntime[]
}
function Field(props: { title: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <label className='risk-field'>
      <span>{t(props.title)}</span>
      {props.children}
    </label>
  )
}
export function AuditFailure(props: { code: string; status?: number }) {
  const { t } = useTranslation()
  const status = props.status ?? 0
  let hint = 'The audit service could not complete this request.'
  if (props.code === 'audit_upstream_error') {
    hint =
      'The audit provider rejected the request. Check its model, channel availability and API route.'
    if (status === 401 || status === 403) {
      hint = 'The audit API key is invalid or does not have permission.'
    }
    if (status === 429) {
      hint = 'The audit provider rate limit or quota was exceeded.'
    }
  } else if (props.code === 'audit_timeout') {
    hint =
      'The audit provider timed out. Check connectivity and the timeout setting.'
  } else if (props.code === 'audit_invalid_response') {
    hint = 'The provider response does not match the selected audit engine.'
  }
  return (
    <div role='status' className='risk-error'>
      <strong>
        {props.code}
        {status > 0 ? ` · HTTP ${status}` : ''}
      </strong>
      <p>{t(hint)}</p>
    </div>
  )
}
export function RiskOverview(props: {
  config: AuditConfig
  runtime?: AuditRuntime
  total: number
  refresh: () => void
  settings: () => void
}) {
  const { t } = useTranslation()
  const config = props.config
  const engineLabel =
    { chat: 'Chat Completions', typesafe: 'TypeSafe' }[config.engine] ??
    'OpenAI'
  const cards = [
    [
      'Audit runtime',
      config.enabled && config.mode !== 'off' ? t('Enabled') : t('Disabled'),
      t(MODE_LABELS[config.mode]),
      Activity,
    ],
    [
      'API Keys',
      String(config.endpoints.filter((n) => n.has_token).length),
      t('API key configured'),
      KeyRound,
    ],
    [
      'Audit scope',
      config.all_groups ? t('All groups') : String(config.groups.length),
      t(MODE_LABELS[config.model_filter]),
      Users,
    ],
    [
      'Audit events',
      String(props.total),
      t('Current filter results'),
      ListChecks,
    ],
  ] as const
  return (
    <>
      <header className='risk-header'>
        <div>
          <h1>{t('Risk control center')}</h1>
          <p>
            {t('Configure content audit policies and review audit records.')}
          </p>
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button variant='outline' onClick={props.refresh}>
            {t('Refresh status')}
          </Button>
          <Button onClick={props.settings}>
            {t('Content audit settings')}
          </Button>
        </div>
      </header>
      <p className='text-muted-foreground text-xs'>
        {t('Audit engine')}: {engineLabel}
      </p>
      <div className='risk-overview'>
        {cards.map(([title, value, meta, Icon], index) => (
          <div className='risk-summary' key={title}>
            <span className={`risk-icon risk-tone-${index}`}>
              <Icon aria-hidden='true' size={18} />
            </span>
            <div>
              <p>{t(title)}</p>
              <strong>{value}</strong>
              {meta && meta !== value && (
                <span className='text-muted-foreground text-xs'>{meta}</span>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className='risk-runtime'>
        <section className='risk-card'>
          <header>
            <h2>{t('Pre-block synchronous status')}</h2>
            <p>
              {t(
                'Synchronous checks only; asynchronous jobs are not included.'
              )}
            </p>
          </header>
          <div className='risk-metrics'>
            {[
              ['sync_active', 'Processing'],
              ['sync_checked', 'Checked requests'],
              ['sync_allowed', 'Passed'],
              ['sync_blocked', 'Blocked'],
              ['sync_errors', 'Audit errors'],
              ['sync_average_ms', 'Average latency'],
            ].map(([key, title], index) => (
              <div className={`risk-tone-${index}`} key={key}>
                <p>{t(title)}</p>
                <strong>
                  {String(props.runtime?.[key] ?? '—')}
                  {key.endsWith('_ms') ? ' ms' : ''}
                </strong>
              </div>
            ))}
          </div>
        </section>
        <section className='risk-card'>
          <header>
            <h2>{t('Audit Key load')}</h2>
            <p>{t('Current audit key activity and latest test results.')}</p>
          </header>
          <div className='risk-key-load'>
            {!config.endpoints.length ? (
              <p className='risk-empty'>{t('No API key')}</p>
            ) : (
              config.endpoints.map((node, index) => {
                const stat = props.runtime?.nodes?.find(
                  (item) => item.id === node.id
                )
                return (
                  <div className='risk-key-row' key={node.id}>
                    <div>
                      <strong>
                        #{index + 1} {node.name}
                      </strong>
                      <p>
                        {t('API key configured')}:{' '}
                        {t(node.has_token ? 'Yes' : 'No')} · {t('Audit errors')}
                        : {stat?.failed ?? 0}
                      </p>
                      {stat?.error_code && (
                        <AuditFailure
                          code={stat.error_code}
                          status={stat.http_status}
                        />
                      )}
                    </div>
                    <div className='risk-key-numbers'>
                      {[
                        ['Processing', stat?.active],
                        ['Total', stat?.total],
                        ['Average latency', stat?.average_ms],
                        ['Latest latency', stat?.latency_ms],
                      ].map(([key, value]) => (
                        <div key={String(key)}>
                          <p>{t(String(key))}</p>
                          <strong>
                            {value ?? 0}
                            {String(key).includes('latency') ? ' ms' : ''}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </section>
      </div>
    </>
  )
}
const tabs = [
  ['basic', 'Basic settings'],
  ['scope', 'Audit scope'],
  ['runtime', 'Runtime queue'],
  ['response', 'Violation handling'],
  ['thresholds', 'Category thresholds'],
  ['keywords', 'Keyword policy'],
  ['retention', 'Log retention'],
]
export function RiskSettings(props: {
  config: AuditConfig
  saving: boolean
  runtime?: AuditRuntime
  onSave: (config: AuditConfig) => Promise<boolean>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(() => structuredClone(props.config))
  const [activeTab, setActiveTab] = useState('basic')
  const [keys, setKeys] = useState('')
  const [replace, setReplace] = useState(false)
  const [clear, setClear] = useState(false)
  const [testing, setTesting] = useState(false)
  const [results, setResults] = useState<
    Record<string, { code: string; status: number; latency: number }>
  >({})
  const [lists, setLists] = useState<Record<string, string>>({})
  const [validation, setValidation] = useState('')
  const [template, setTemplate] = useState<AuditNode>(() =>
    props.config.endpoints[0]
      ? { ...props.config.endpoints[0], token: undefined }
      : {
          id: '',
          name: '',
          base_url: '',
          model:
            props.config.engine === 'typesafe'
              ? 'jev-latest'
              : 'omni-moderation-latest',
          has_token: false,
          token_status: 'missing',
          enabled: true,
          timeout_ms: 3000,
          input_limit: 16000,
          proxy: '',
        }
  )
  const update = <K extends keyof AuditConfig>(key: K, value: AuditConfig[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }))
  const updateTemplate = (patch: Partial<AuditNode>) => {
    setTemplate((previous) => ({ ...previous, ...patch }))
    setDraft((previous) => ({
      ...previous,
      endpoints: previous.endpoints.map((node) => ({ ...node, ...patch })),
    }))
  }
  const toggle = (key: keyof AuditConfig, title: string) => (
    <label className='risk-toggle'>
      <span>{t(title)}</span>
      <input
        type='checkbox'
        checked={Boolean(draft[key])}
        onChange={(event) => update(key, event.target.checked)}
      />
    </label>
  )
  const number = (
    key: keyof AuditConfig,
    title: string,
    min: number,
    max: number
  ) => (
    <Field title={title}>
      <input
        className='risk-input'
        type='number'
        required
        min={min}
        max={max}
        value={Number(draft[key])}
        onChange={(event) => update(key, event.target.valueAsNumber)}
      />
    </Field>
  )
  const select = (key: keyof AuditConfig, title: string, values: string[]) => (
    <Field title={title}>
      <select
        className='risk-input'
        value={String(draft[key])}
        onChange={(event) => update(key, event.target.value)}
      >
        {values.map((value) => (
          <option key={value} value={value}>
            {t(MODE_LABELS[value] ?? value)}
          </option>
        ))}
      </select>
    </Field>
  )
  const list = (
    key: 'groups' | 'models' | 'blocked_keywords' | 'allow_user_ids',
    title: string
  ) => (
    <Field title={title}>
      <textarea
        className='risk-input'
        rows={5}
        value={lists[key] ?? draft[key].join('\n')}
        onChange={(event) =>
          setLists((previous) => ({ ...previous, [key]: event.target.value }))
        }
      />
    </Field>
  )
  const inputKeys = [
    ...new Set(
      keys
        .split(/\r?\n/)
        .map((key) => key.trim())
        .filter(Boolean)
    ),
  ]
  const makeNodes = () => [
    ...(replace || clear ? [] : draft.endpoints),
    ...inputKeys.map((token, index) => ({
      ...template,
      id: crypto.randomUUID(),
      name: `Key ${index + 1 + (replace ? 0 : draft.endpoints.length)}`,
      token,
      clear_token: false,
      has_token: false,
      token_status: 'missing',
    })),
  ]
  const testNodes = async (nodes: AuditNode[]) => {
    setTesting(true)
    for (const node of nodes) {
      const started = performance.now()
      try {
        const response = await probeAuditNode(
          'risk-control',
          node,
          draft.engine
        )
        setResults((previous) => ({
          ...previous,
          [node.id]: { code: '', status: 200, latency: response.latency_ms },
        }))
      } catch (error) {
        const response = (
          error as {
            response?: { data?: { message?: string; http_status?: number } }
          }
        ).response?.data
        setResults((previous) => ({
          ...previous,
          [node.id]: {
            code: response?.message ?? 'audit_unavailable',
            status: response?.http_status ?? 0,
            latency: Math.round(performance.now() - started),
          },
        }))
      }
    }
    setTesting(false)
  }
  const submit = async () => {
    const nodes = makeNodes()
    if (nodes.length > 32) {
      setValidation(t('Select up to 32 audit keys.'))
      setActiveTab('basic')
      return
    }
    const next = { ...draft, endpoints: nodes }
    for (const key of ['groups', 'models', 'blocked_keywords'] as const) {
      if (lists[key] !== undefined) {
        next[key] = lists[key]
          .split(/[\n,]/)
          .map((value) => value.trim())
          .filter(Boolean)
      }
    }
    if (lists.allow_user_ids !== undefined) {
      next.allow_user_ids = lists.allow_user_ids
        .split(/[\n,\s]+/)
        .filter(Boolean)
        .map(Number)
    }
    if (await props.onSave(next)) props.onClose()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !props.saving && !testing) props.onClose()
      }}
    >
      <DialogContent className='risk-settings' showCloseButton={false}>
        <header className='risk-modal-title'>
          <DialogTitle>{t('Content audit settings')}</DialogTitle>
          <Button
            variant='ghost'
            size='icon-sm'
            disabled={props.saving || testing}
            aria-label={t('Close')}
            onClick={props.onClose}
          >
            ×
          </Button>
        </header>
        <form
          className='risk-settings-form'
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(String(value))}
            className='risk-settings-tabs'
          >
            <TabsList variant='line' className='risk-settings-tablist'>
              {tabs.map(([value, title]) => (
                <TabsTrigger key={value} value={value}>
                  {t(title)}
                </TabsTrigger>
              ))}
            </TabsList>
            <div className='risk-settings-scroll'>
              <TabsContent value='basic' keepMounted>
                <div className='risk-form-grid'>
                  {toggle('enabled', 'Enable audit')}
                  {select('mode', 'Audit mode', [
                    'off',
                    'observe',
                    'pre_block',
                  ])}
                  <Field title='Audit engine'>
                    <select
                      className='risk-input'
                      value={draft.engine}
                      onChange={(event) => update('engine', event.target.value)}
                    >
                      <option value='openai'>OpenAI</option>
                      <option value='typesafe'>TypeSafe</option>
                      <option value='chat'>
                        Chat Completions (/v1/chat/completions)
                      </option>
                    </select>
                  </Field>
                  <Field title='Node base URL'>
                    <input
                      className='risk-input'
                      type='url'
                      value={template.base_url}
                      onChange={(event) =>
                        updateTemplate({ base_url: event.target.value })
                      }
                    />
                  </Field>
                  <Field title='Audit model'>
                    <input
                      className='risk-input'
                      value={template.model}
                      onChange={(event) =>
                        updateTemplate({ model: event.target.value })
                      }
                    />
                  </Field>
                  <Field title='Timeout milliseconds'>
                    <input
                      className='risk-input'
                      type='number'
                      min={100}
                      max={30000}
                      value={template.timeout_ms}
                      onChange={(event) =>
                        updateTemplate({
                          timeout_ms: event.target.valueAsNumber,
                        })
                      }
                    />
                  </Field>
                  {number('retry_count', 'Asynchronous retries', 0, 5)}
                  <Field title='Sample rate (%)'>
                    <input
                      className='risk-input'
                      type='number'
                      min={0}
                      max={100}
                      value={draft.sample_rate * 100}
                      onChange={(event) =>
                        update('sample_rate', event.target.valueAsNumber / 100)
                      }
                    />
                  </Field>
                  <Field title='Node proxy URL'>
                    <input
                      className='risk-input'
                      type='url'
                      value={template.proxy}
                      placeholder={t('No proxy')}
                      onChange={(event) =>
                        updateTemplate({ proxy: event.target.value })
                      }
                    />
                  </Field>
                  <Field title='Characters per chunk'>
                    <input
                      className='risk-input'
                      type='number'
                      min={128}
                      max={100000}
                      value={template.input_limit}
                      onChange={(event) =>
                        updateTemplate({
                          input_limit: event.target.valueAsNumber,
                        })
                      }
                    />
                  </Field>
                </div>
                <p className='risk-help'>
                  {draft.engine === 'openai' &&
                    t(
                      'OpenAI moderation requires a model supporting /v1/moderations, not a chat model.'
                    )}
                </p>
                <section className='risk-key-panel'>
                  <header>
                    <div>
                      <strong>API Keys</strong>
                      <p>
                        {t(
                          'New keys are appended when saving. Saved keys are never displayed.'
                        )}
                      </p>
                    </div>
                    <div className='flex flex-wrap gap-2'>
                      <Button
                        tone='violet'
                        type='button'
                        variant='outline'
                        size='sm'
                        disabled={testing || !inputKeys.length}
                        onClick={() =>
                          void testNodes(makeNodes().slice(-inputKeys.length))
                        }
                      >
                        {t('Test entered keys')}
                      </Button>
                      <Button
                        tone='violet'
                        type='button'
                        variant='outline'
                        size='sm'
                        disabled={testing || !draft.endpoints.length}
                        onClick={() => void testNodes(draft.endpoints)}
                      >
                        {t('Test saved keys')}
                      </Button>
                      <Button
                        type='button'
                        variant='outline'
                        size='sm'
                        onClick={() => setClear((value) => !value)}
                      >
                        {t(clear ? 'Undo clear keys' : 'Clear saved keys')}
                      </Button>
                    </div>
                  </header>
                  <div className='risk-key-columns'>
                    <div>
                      <div className='risk-key-mode'>
                        <span>{t('Write mode')}</span>
                        <label>
                          <input
                            type='radio'
                            name='key-write-mode'
                            checked={!replace}
                            onChange={() => setReplace(false)}
                          />
                          {t('Append keys')}
                        </label>
                        <label>
                          <input
                            type='radio'
                            name='key-write-mode'
                            checked={replace}
                            onChange={() => setReplace(true)}
                          />
                          {t('Replace keys')}
                        </label>
                      </div>
                      <textarea
                        className='risk-input'
                        aria-label={t('New API keys, one per line')}
                        rows={7}
                        autoComplete='off'
                        spellCheck={false}
                        value={keys}
                        onChange={(event) => setKeys(event.target.value)}
                        placeholder={t('New API keys, one per line')}
                      />
                      {(clear || replace) && (
                        <p role='status' className='risk-error'>
                          {t('Saving will remove the previously saved keys.')}
                        </p>
                      )}
                      {validation && (
                        <p role='alert' className='risk-error'>
                          {validation}
                        </p>
                      )}
                    </div>
                    <div>
                      <h3>{t('Key availability')}</h3>
                      <p className='risk-help'>
                        {t(
                          'Keys run in order with failover. Changes apply after saving.'
                        )}
                      </p>
                      {draft.endpoints.map((node, index) => {
                        const result = results[node.id]
                        const stat = props.runtime?.nodes?.find(
                          (item) => item.id === node.id
                        )
                        return (
                          <div className='risk-saved-key' key={node.id}>
                            <div className='flex items-center justify-between gap-2'>
                              <strong>
                                #{index + 1} {node.name}
                              </strong>
                              <label>
                                <input
                                  type='checkbox'
                                  checked={node.enabled}
                                  onChange={(event) =>
                                    update(
                                      'endpoints',
                                      draft.endpoints.map((item) =>
                                        item.id === node.id
                                          ? {
                                              ...item,
                                              enabled: event.target.checked,
                                            }
                                          : item
                                      )
                                    )
                                  }
                                />
                                {t('Enable node')}
                              </label>
                              <Button
                                tone='danger'
                                type='button'
                                variant='ghost'
                                size='sm'
                                aria-label={`${t('Remove')} ${node.name}`}
                                onClick={() =>
                                  update(
                                    'endpoints',
                                    draft.endpoints.filter(
                                      (item) => item.id !== node.id
                                    )
                                  )
                                }
                              >
                                ×
                              </Button>
                            </div>
                            <p>
                              {t(
                                MODE_LABELS[node.token_status] ??
                                  node.token_status
                              )}{' '}
                              · {result?.latency ?? stat?.latency_ms ?? 0} ms
                            </p>
                            {(result?.code ||
                              (!result && stat?.error_code)) && (
                              <AuditFailure
                                code={result?.code ?? stat?.error_code ?? ''}
                                status={result?.status ?? stat?.http_status}
                              />
                            )}{' '}
                            {result && !result.code && (
                              <p className='text-success'>
                                {t('Audit node test succeeded')}
                              </p>
                            )}
                          </div>
                        )
                      })}
                      {Object.entries(results)
                        .filter(
                          ([id]) =>
                            !draft.endpoints.some((node) => node.id === id)
                        )
                        .map(([id, result]) => (
                          <div className='risk-saved-key' key={id}>
                            {result.code ? (
                              <AuditFailure
                                code={result.code}
                                status={result.status}
                              />
                            ) : (
                              <p>
                                {t('Audit node test succeeded')} ·{' '}
                                {result.latency} ms
                              </p>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                </section>
              </TabsContent>
              <TabsContent value='scope' keepMounted>
                <div className='space-y-5'>
                  {toggle('all_groups', 'Audit all groups')}
                  {!draft.all_groups &&
                    list('groups', 'Group names, one per line')}
                  {list(
                    'allow_user_ids',
                    'Allowlisted user IDs, separated by commas'
                  )}
                  {select('model_filter', 'Model scope', [
                    'all',
                    'include',
                    'exclude',
                  ])}
                  {draft.model_filter !== 'all' &&
                    list('models', 'Model names, one per line')}
                </div>
              </TabsContent>
              <TabsContent value='runtime' keepMounted>
                <div className='risk-form-grid'>
                  {number('worker_count', 'Audit workers', 1, 32)}
                  {number('queue_capacity', 'Queue capacity', 1, 100000)}
                </div>
              </TabsContent>
              <TabsContent value='response' keepMounted>
                <div className='space-y-5'>
                  {toggle(
                    'auto_ban_enabled',
                    'Automatically ban users at threshold'
                  )}
                  {toggle('email_on_hit', 'Email user on a moderation hit')}
                  {toggle(
                    'cyber_policy_exclude_from_ban_count',
                    'Exclude Cyber policy events from ban count'
                  )}
                  <div className='risk-form-grid'>
                    {number('ban_threshold', 'Violations before ban', 1, 1000)}
                    {number(
                      'violation_window_hours',
                      'Violation window hours',
                      1,
                      8760
                    )}
                    {number('block_status', 'Blocking HTTP status', 400, 499)}
                    <Field title='Blocking message'>
                      <input
                        className='risk-input'
                        value={draft.block_message}
                        maxLength={1000}
                        onChange={(event) =>
                          update('block_message', event.target.value)
                        }
                      />
                    </Field>
                  </div>
                </div>
              </TabsContent>
              <TabsContent value='thresholds' keepMounted>
                <div className='risk-form-grid'>
                  {MODERATION_CATEGORIES.map((category) => (
                    <Field key={category} title={CATEGORY_LABELS[category]}>
                      <input
                        className='risk-input'
                        type='number'
                        min={0}
                        max={1}
                        step={0.01}
                        required
                        value={draft.thresholds[category] ?? 0.5}
                        onChange={(event) =>
                          update('thresholds', {
                            ...draft.thresholds,
                            [category]: event.target.valueAsNumber,
                          })
                        }
                      />
                    </Field>
                  ))}
                </div>
              </TabsContent>
              <TabsContent value='keywords' keepMounted>
                <div className='space-y-5'>
                  {select('keyword_blocking_mode', 'Keyword policy', [
                    'keyword_only',
                    'keyword_and_api',
                    'api_only',
                  ])}
                  {list('blocked_keywords', 'Blocked keywords, one per line')}
                  {toggle(
                    'pre_hash_check_enabled',
                    'Reuse blocked prompt hash results for the same configuration'
                  )}
                </div>
              </TabsContent>
              <TabsContent value='retention' keepMounted>
                <div className='space-y-5'>
                  {toggle('store_pass_events', 'Store passed events')}
                  <div className='risk-form-grid'>
                    {number(
                      'hit_retention_days',
                      'Hit retention days',
                      1,
                      3650
                    )}
                    {number(
                      'pass_retention_days',
                      'Pass retention days',
                      1,
                      3650
                    )}
                  </div>
                </div>
              </TabsContent>
            </div>
          </Tabs>
          <footer className='risk-settings-footer'>
            <span className='text-muted-foreground mr-auto text-xs'>
              {t('Configuration version')}: {draft.config_version}
            </span>
            <Button
              type='button'
              variant='outline'
              disabled={props.saving || testing}
              onClick={props.onClose}
            >
              {t('Cancel')}
            </Button>
            <Button
              type='submit'
              disabled={props.saving || testing}
            >
              {t('Save audit configuration')}
            </Button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  )
}
