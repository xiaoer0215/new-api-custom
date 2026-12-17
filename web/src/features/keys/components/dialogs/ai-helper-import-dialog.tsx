import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useStatus } from '@/hooks/use-status'
import { getUserGroups, getUserModels } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { ApiKey } from '../../types'
import {
  buildAIHelperURL,
  normalizeBaseUrl,
  type AIHelperImportTarget,
} from './ai-helper-import-link'

const TARGETS = {
  claude_code: { label: 'Claude Code' },
  codex: { label: 'Codex' },
  gemini_cli: { label: 'Gemini CLI' },
} as const
type Target = AIHelperImportTarget

function importName(target: Target): string {
  const host = window.location.hostname.replace(/^www\./i, '')
  const short =
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host === 'localhost'
      ? 'NewAPI'
      : host.split('.').at(-2) || 'NewAPI'
  return `${short} ${TARGETS[target].label}`
}

function parseEndpoints(value: unknown): string[] {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value || '[]') : value
    if (!Array.isArray(parsed)) return []
    const endpoints = parsed
      .map((item: string | { url?: string }) => {
        const raw = typeof item === 'string' ? item : item?.url
        return typeof raw === 'string' ? normalizeBaseUrl(raw) : ''
      })
      .filter((raw) => {
        try {
          const url = new URL(raw)
          return (
            url.protocol === 'https:' &&
            Boolean(url.hostname) &&
            !url.username &&
            !url.password &&
            !url.search &&
            !url.hash
          )
        } catch {
          return false
        }
      })
    return [...new Set(endpoints)].slice(0, 2)
  } catch {
    return []
  }
}

export function AIHelperImportDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tokenKey: string
  token?: ApiKey | null
}) {
  const { t, i18n } = useTranslation()
  const { status } = useStatus()
  const [target, setTarget] = useState<Target>('claude_code')
  const [name, setName] = useState('')
  const [model, setModel] = useState('')
  const [endpoint, setEndpoint] = useState('')
  const endpoints = useMemo(() => {
    const published = parseEndpoints(status?.api_endpoints)
    if (published.length) return published
    return window.location.protocol === 'https:' ? [window.location.origin] : []
  }, [status?.api_endpoints])
  const key = props.tokenKey.startsWith('sk-')
    ? props.tokenKey
    : `sk-${props.tokenKey}`
  const { data: modelNames = [], isLoading } = useQuery({
    queryKey: [
      'user-models-ai-helper',
      props.token?.group,
      props.token?.auto_groups,
      props.token?.model_limits,
    ],
    queryFn: async () => {
      const groups =
        props.token?.group === 'auto'
          ? props.token.auto_groups?.length
            ? props.token.auto_groups
            : Object.keys(
                requireServerSuccess(await getUserGroups()).data ?? {}
              )
          : [props.token?.group ?? '']
      const grouped = await Promise.all(
        (groups.length ? groups : ['']).map(async (group) => {
          const result = requireServerSuccess(await getUserModels(group))
          return result.data ?? []
        })
      )
      const available = [...new Set(grouped.flat())]
      if (props.token?.model_limits_enabled && props.token.model_limits) {
        const allowed = new Set(
          props.token.model_limits.split(',').filter(Boolean)
        )
        return available.filter((item) => allowed.has(item))
      }
      return available
    },
    enabled: props.open && Boolean(props.token),
    staleTime: 5 * 60 * 1000,
  })
  const options = useMemo(
    () => modelNames.map((value) => ({ value, label: value })),
    [modelNames]
  )

  useEffect(() => {
    if (!props.open) return
    setTarget('claude_code')
    setName(importName('claude_code'))
    setModel('')
    setEndpoint(endpoints[0] || '')
  }, [props.open, endpoints])

  const chooseTarget = (value: string) => {
    if (!(value in TARGETS)) return
    const next = value as Target
    setTarget(next)
    setModel('')
    setName(importName(next))
  }

  const openClient = () => {
    if (!key || !model || !endpoint || !name.trim()) {
      toast.warning(t('Please select a primary model'))
      return
    }
    window.location.assign(
      buildAIHelperURL(
        target,
        name.trim(),
        endpoint,
        key,
        model,
        i18n.resolvedLanguage || i18n.language
      )
    )
    toast.info(
      t(
        'If the app does not open, install the desktop client and allow the browser to open it.'
      )
    )
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Import to AI Helper')}
      contentClassName='sm:max-w-md'
      contentHeight='auto'
      bodyClassName='space-y-4'
      footer={
        <>
          <Button variant='outline' onClick={() => props.onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button
            onClick={openClient}
            disabled={!props.tokenKey || !name.trim() || !model || !endpoint}
          >
            {t('Open AI Helper')}
          </Button>
        </>
      }
    >
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Choose an application and model. AI Helper verifies the site node, then asks you to confirm before writing its native config.'
          )}
        </p>
        <div className='space-y-2'>
          <Label>{t('Application')}</Label>
          <RadioGroup
            value={target}
            onValueChange={chooseTarget}
            className='flex flex-wrap gap-4'
          >
            {(
              Object.entries(TARGETS) as [Target, (typeof TARGETS)[Target]][]
            ).map(([id, item]) => (
              <div key={id} className='flex items-center gap-2'>
                <RadioGroupItem id={`ai-helper-${id}`} value={id} />
                <Label htmlFor={`ai-helper-${id}`}>{item.label}</Label>
              </div>
            ))}
          </RadioGroup>
        </div>
        <div className='space-y-2'>
          <Label htmlFor='ai-helper-import-name'>{t('Name')}</Label>
          <Input
            id='ai-helper-import-name'
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className='space-y-2'>
          <Label>{t('Primary Model')}</Label>
          <Combobox
            value={model}
            onValueChange={(value) => setModel(value || '')}
            options={options}
            placeholder={
              isLoading ? t('Loading...') : t('Please select a model')
            }
            searchPlaceholder={t('Search models')}
            emptyText={t('No models available')}
          />
        </div>
        <div className='space-y-2'>
          <Label htmlFor='ai-helper-endpoint'>{t('API endpoint')}</Label>
          <select
            id='ai-helper-endpoint'
            className='border-input bg-background h-9 w-full rounded-md border px-3 text-sm'
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
          >
            <option value='' disabled>
              {t('Please select an API endpoint')}
            </option>
            {endpoints.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <p className='text-muted-foreground text-xs'>
          {t(
            'The import link contains your API key. Use it only on a trusted device; AI Helper asks for confirmation before saving it.'
          )}
        </p>
      </div>
    </Dialog>
  )
}
