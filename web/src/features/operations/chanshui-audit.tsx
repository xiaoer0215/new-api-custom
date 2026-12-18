import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { v4 as uuid } from 'uuid'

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
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  CHANNEL_TYPE_NEW_API,
  CHANNEL_TYPE_SUB2API,
} from '@/features/channels/constants'
import type { Channel } from '@/features/channels/types'
import { toIntlLocale } from '@/i18n/languages'
import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { api } from '@/lib/api'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import type { Audit } from './chanshui-audit-api'
import { ChanshuiRules, type AuditRules } from './chanshui-rules'

const defaultAuditRules: AuditRules = {
  match: 'any',
  expected_model: '',
  rules: [{ type: 'fingerprint_mismatch' }],
}
const sectionLabels: Record<string, string> = {
  fingerprint: 'Model fingerprint',
  tools: 'Tools',
  web: 'Web search',
  cache: 'Cache',
  injection: 'Prompt injection and jailbreak',
  knowledge: 'Knowledge cutoff',
  thinking: 'Reasoning',
  iq: 'IQ',
  vision: 'Vision',
  token_inflation: 'Token inflation',
}
const sectionNames = Object.keys(sectionLabels)
type AuditConfig = {
  model: string
  policy: {
    protocol: string
    timeout: number
    sections: string[]
    stop_condition: AuditRules
  }
}

export function ChanshuiAuditCell({
  channel,
  audit,
  loading,
  failed,
}: {
  channel: Channel
  audit?: Audit
  loading: boolean
  failed: boolean
}) {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.auth.user)
  const configURL = `/api/channel/quality/chanshui/${channel.id}/config`
  const editable =
    hasPermission(
      user,
      ADMIN_PERMISSION_RESOURCES.CHANNEL,
      ADMIN_PERMISSION_ACTIONS.SENSITIVE_WRITE
    ) &&
    [1, 14, CHANNEL_TYPE_NEW_API, CHANNEL_TYPE_SUB2API].includes(
      channel.type
    ) &&
    !channel.channel_info?.is_multi_key &&
    Boolean(channel.models)
  const config = useQuery({
    queryKey: ['chanshui-config', user?.id, channel.id],
    enabled: editable,
    refetchOnWindowFocus: false,
    queryFn: async () =>
      requireServerSuccess((await api.get(configURL)).data)
        .data as AuditConfig | null,
  })
  if (editable && config.isPending) return <p>{t('Loading…')}</p>
  if (editable && config.isError) {
    return (
      <div role='alert'>
        {getServerErrorMessage(config.error)}{' '}
        <Button variant='outline' onClick={() => void config.refetch()}>
          {t('Refresh')}
        </Button>
      </div>
    )
  }
  return (
    <AuditEditor
      {...{ channel, audit, loading, failed, editable, configURL }}
      saved={config.data}
    />
  )
}

function AuditEditor({
  channel,
  audit,
  loading,
  failed,
  editable,
  configURL,
  saved,
}: {
  channel: Channel
  audit?: Audit
  loading: boolean
  failed: boolean
  editable: boolean
  configURL: string
  saved?: AuditConfig | null
}) {
  const { t, i18n } = useTranslation()
  const client = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const [requestId, setRequestId] = useState(() => uuid())

  const [rules, setRules] = useState(
    saved?.policy.stop_condition ?? defaultAuditRules
  )
  const [protocol, setProtocol] = useState(saved?.policy.protocol ?? 'auto')
  const [timeout, setTimeoutSeconds] = useState(saved?.policy.timeout ?? 360)
  const [sections, setSections] = useState(
    saved?.policy.sections ?? ['fingerprint']
  )
  const models = (channel.models ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
  const initialModel =
    saved?.model ?? models.find((m) => m === channel.test_model) ?? models[0]
  const [model, setModel] = useState(
    models.includes(initialModel) ? initialModel : ''
  )
  const active = audit?.status === 'running' || audit?.status === 'submitting'
  const policy = { protocol, timeout, sections, stop_condition: rules }
  const invalid =
    !models.includes(model) ||
    !Number.isInteger(timeout) ||
    timeout < 10 ||
    timeout > 600 ||
    rules.rules.some(
      (rule) =>
        (rule.type === 'fingerprint_mismatch' &&
          sections.length > 0 &&
          !sections.includes('fingerprint')) ||
        (rule.type === 'section_status' &&
          (!rule.status?.trim() ||
            (sections.length > 0 && !sections.includes(rule.section ?? '')))) ||
        (rule.type === 'total_score_below' &&
          (rule.threshold == null ||
            rule.threshold < 0 ||
            rule.threshold > 100 ||
            (sections.length === 1 && sections[0] === 'knowledge')))
    )
  const reasons: Record<string, string> = {
    evidence_missing: t('Insufficient audit evidence'),
    rules_clear: t('No audit rule matched'),
    score_below_threshold: t('Total score below threshold'),
    section_status_matched: t('Section status matches'),
    expired: t('Expired'),
    cancelled: t('Canceled'),
    audit_result_invalid: t('Audit result could not be verified'),
    fingerprint_evidence_missing: t('Fingerprint evidence is missing'),
    fingerprint_match: t('Fingerprint matches the expected model'),
    fingerprint_mismatch: t('Fingerprint differs from the expected model'),
    fingerprint_probe_incomplete: t('Fingerprint probe did not complete'),
  }
  const reasonText = [...new Set(audit?.reason?.split(',') ?? [])]
    .map((code) =>
      /^http_\d{3}$/.test(code) ? `HTTP ${code.slice(5)}` : reasons[code]
    )
    .filter(Boolean)
    .join(' · ')
  const mutation = useMutation({
    retry: false,
    mutationFn: async (run: boolean) => {
      requireServerSuccess((await api.put(configURL, { model, policy })).data)
      void client.invalidateQueries({ queryKey: ['chanshui-plans'] })
      if (!run) return
      const response = await api.post(
        `/api/channel/quality/chanshui/${channel.id}`,
        {
          model,
          confirmed: true,
          request_id: requestId,
          policy,
        }
      )
      return requireServerSuccess(response.data)
    },
    onSuccess: () => {
      setConfirm(false)
      setRequestId(uuid())
      void client.invalidateQueries({ queryKey: ['chanshui-config'] })
    },
    onSettled: () =>
      client.invalidateQueries({ queryKey: ['chanshui-audits'] }),
  })
  let status = t('Audit inconclusive')
  if (failed) status = t('Failed to load')
  else if (loading) status = '…'
  else if (!audit) status = t('No data')
  else if (active) status = t('Running')
  else if (audit.status === 'passed') status = t('Passed')
  else if (audit.status === 'degraded') status = t('Quality degraded')
  return (
    <div className='grid min-w-0 gap-3'>
      <div className='flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b pb-3'>
        <strong className='text-sm'>{t('Result')}</strong>
        <span aria-live='polite' className='text-sm'>
          {status}
        </span>
        {audit && (
          <small className='text-muted-foreground break-all'>
            {audit.model} ·{' '}
            {new Date(audit.created_at * 1000).toLocaleString(
              toIntlLocale(i18n.language)
            )}
          </small>
        )}
        {audit?.detected_model && (
          <small className='text-muted-foreground break-all'>
            {t('Detected model: {{model}}', { model: audit.detected_model })}
          </small>
        )}
        {reasonText && (
          <small className='text-muted-foreground break-all'>
            {reasonText}
          </small>
        )}
      </div>
      {editable && (
        <div className='grid min-w-0 gap-3'>
          <label className='grid gap-2 text-sm'>
            {t('Model')}
            <NativeSelect
              className='w-full'
              value={model}
              disabled={mutation.isPending}
              onChange={(event) => {
                setModel(event.target.value)
                setRequestId(uuid())
                mutation.reset()
              }}
            >
              {models.map((name) => (
                <NativeSelectOption value={name} key={name}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <fieldset
            className='grid min-w-0 gap-3'
            disabled={mutation.isPending}
            onChange={() => setRequestId(uuid())}
          >
            <label className='grid gap-1 text-sm'>
              {t('API Endpoint')}
              <Input readOnly value='https://chanshui.dev' />
            </label>
            <div className='grid gap-3 sm:grid-cols-2'>
              <label className='grid gap-1 text-sm'>
                {t('HTTP Protocol')}
                <NativeSelect
                  className='w-full'
                  value={protocol}
                  onChange={(e) => setProtocol(e.target.value)}
                >
                  {['auto', 'chat', 'anthropic', 'openai'].map((p) => (
                    <NativeSelectOption key={p} value={p}>
                      {p}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <label className='grid gap-1 text-sm'>
                {t('Audit timeout (seconds)')}
                <Input
                  type='number'
                  min={10}
                  max={600}
                  value={timeout || ''}
                  onChange={(e) => setTimeoutSeconds(Number(e.target.value))}
                />
              </label>
            </div>
            <details>
              <summary className='cursor-pointer text-sm font-medium'>
                {t('Audit section')} · {sections.length || t('All')}
              </summary>
              <div className='mt-3 grid gap-2 sm:grid-cols-2'>
                <label className='flex items-center gap-2 sm:col-span-2'>
                  <Checkbox
                    checked={!sections.length}
                    onCheckedChange={() => {
                      setSections([])
                      setRequestId(uuid())
                    }}
                  />
                  {t('All')}
                </label>
                {sectionNames.map((s) => (
                  <label key={s} className='flex items-center gap-2 text-sm'>
                    <Checkbox
                      checked={!sections.length || sections.includes(s)}
                      disabled={sections.length === 1 && sections[0] === s}
                      onCheckedChange={(checked) => {
                        setSections(
                          checked
                            ? [...sections, s]
                            : (sections.length
                                ? sections
                                : sectionNames
                              ).filter((v) => v !== s)
                        )
                        setRequestId(uuid())
                      }}
                    />
                    {t(sectionLabels[s])}
                  </label>
                ))}
              </div>
            </details>
            <ChanshuiRules
              value={rules}
              onChange={(next) => {
                setRules(next)
                setRequestId(uuid())
                mutation.reset()
              }}
            />
            {invalid && (
              <p role='alert' className='text-destructive text-xs'>
                {t(
                  'Check the model, timeout, and rules against the selected audit sections.'
                )}
              </p>
            )}
          </fieldset>
          {mutation.isError && (
            <p className='text-destructive' role='alert'>
              {getServerErrorMessage(mutation.error)}
            </p>
          )}
          <div className='flex flex-wrap justify-end gap-2'>
            {mutation.isSuccess && !mutation.variables && (
              <span
                role='status'
                className='text-muted-foreground self-center text-sm'
              >
                {t('Saved')}
              </span>
            )}
            <Button
              tone='info'
              variant='outline'
              disabled={mutation.isPending || invalid}
              onClick={() => mutation.mutate(false)}
            >
              {t('Save configuration')}
            </Button>
            <Button
              variant='violet'
              disabled={
                failed || loading || active || invalid || mutation.isPending
              }
              onClick={() => setConfirm(true)}
            >
              {t('Test fingerprint')}
            </Button>
          </div>
          <Dialog
            open={confirm}
            onOpenChange={(open) => {
              if (!mutation.isPending) setConfirm(open)
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('Chanshui fingerprint audit')}</DialogTitle>
                <DialogDescription>
                  {t(
                    'Send the upstream URL and API key for {{channel}} to chanshui.dev to test the selected model? The test may incur usage charges.',
                    { channel: `${channel.name} (#${channel.id})` }
                  )}
                </DialogDescription>
              </DialogHeader>

              {mutation.isError && (
                <p role='alert'>{getServerErrorMessage(mutation.error)}</p>
              )}
              <DialogFooter>
                <Button
                  variant='outline'
                  disabled={mutation.isPending}
                  onClick={() => setConfirm(false)}
                >
                  {t('Cancel')}
                </Button>
                <Button
                  disabled={
                    failed || loading || active || invalid || mutation.isPending
                  }
                  onClick={() => mutation.mutate(true)}
                >
                  {t('Confirm')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </div>
  )
}
