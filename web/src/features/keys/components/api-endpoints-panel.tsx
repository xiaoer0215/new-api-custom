import {
  ArrowUpRight,
  Copy,
  Globe,
  Loader2,
  Server,
  Signal,
  WifiOff,
  Activity,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useStatus } from '@/hooks/use-status'
import { localizedNavigationHref } from '@/i18n/language-routing'
import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { getQuickStartUrl } from '@/lib/docs-url'
import { cn } from '@/lib/utils'

import { ApiKeyIllustration } from './api-key-illustration'

type Endpoint = { id?: number; url: string; is_default?: boolean }
type TestResult = { status: 'ok'; latency: number } | { status: 'fail' }

function parseEndpoints(value: unknown): Endpoint[] {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value || '[]') : value
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item, index) => ({
        id: Number(item?.id) || index + 1,
        url: String(typeof item === 'string' ? item : item?.url || '')
          .trim()
          .replace(/\/+$/, ''),
        is_default: index === 0,
      }))
      .filter(
        (item, index, rows) =>
          item.url && rows.findIndex((row) => row.url === item.url) === index
      )
      .slice(0, 2)
  } catch {
    return []
  }
}

export function ApiEndpointsPanel() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const autoTestedRef = useRef(new Set<string>())
  const [testingMap, setTestingMap] = useState<Record<string, boolean>>({})
  const [resultMap, setResultMap] = useState<Record<string, TestResult>>({})
  const endpoints = useMemo(
    () => parseEndpoints(status?.api_endpoints),
    [status?.api_endpoints]
  )

  const testEndpoint = useCallback(async (url: string) => {
    setTestingMap((prev) => ({ ...prev, [url]: true }))
    try {
      const res = await api.get('/api/endpoint/test', {
        params: { url },
        skipBusinessError: true,
        skipErrorHandler: true,
        disableDuplicate: true,
      })
      const data = res.data || {}
      if (!data.success) throw new Error(data.message || 'Endpoint test failed')
      const latency = Number(data.latency_ms)
      if (!Number.isFinite(latency) || latency < 0) {
        throw new Error('Invalid latency')
      }
      setResultMap((prev) => ({ ...prev, [url]: { status: 'ok', latency } }))
    } catch {
      setResultMap((prev) => ({ ...prev, [url]: { status: 'fail' } }))
    } finally {
      setTestingMap((prev) => ({ ...prev, [url]: false }))
    }
  }, [])

  useEffect(() => {
    endpoints.forEach((endpoint) => {
      if (!autoTestedRef.current.has(endpoint.url)) {
        autoTestedRef.current.add(endpoint.url)
        void testEndpoint(endpoint.url)
      }
    })
  }, [endpoints, testEndpoint])

  const rows = endpoints.length
    ? endpoints
    : [
        {
          url:
            (typeof status?.server_address === 'string' &&
              status.server_address.trim()) ||
            window.location.origin,
        },
      ]
  return (
    <Card
      data-card-hover='false'
      className='relative isolate flex min-w-0 shrink-0 gap-2.5 overflow-hidden rounded-lg p-3.5 shadow-none @min-[560px]/keys:gap-4 @min-[560px]/keys:px-5 @min-[950px]/keys:flex-row @min-[950px]/keys:items-center @min-[950px]/keys:gap-6 @min-[950px]/keys:py-5 @min-[1050px]/keys:pe-[clamp(13rem,27cqi,25rem)]'
    >
      <div className='flex items-center justify-between gap-2 @min-[950px]/keys:min-w-44 @min-[950px]/keys:flex-col @min-[950px]/keys:items-start @min-[950px]/keys:border-e @min-[950px]/keys:pe-6'>
        <h1 className='text-base font-semibold tracking-tight sm:text-[23px] sm:leading-8'>
          {t('API Keys')}
        </h1>
        <a
          className='text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[13px] transition-colors hover:underline'
          href={localizedNavigationHref(getQuickStartUrl(status?.docs_link))}
          target='_blank'
          rel='noreferrer'
        >
          {t('Quick start')}
          <ArrowUpRight className='size-4' />
        </a>
      </div>
      <div className='grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(5rem,auto)_auto] gap-x-1.5 gap-y-2 @min-[560px]/keys:grid-cols-[max-content_minmax(0,21rem)_minmax(7rem,max-content)_max-content] @min-[560px]/keys:justify-start @min-[560px]/keys:gap-x-3 @min-[560px]/keys:gap-y-2.5'>
        {rows.map(({ url }, index) => {
          const testing = testingMap[url]
          const result = resultMap[url]
          let tone = 'bg-muted text-muted-foreground'
          let statusIcon = null
          let statusLabel = '—'
          if (testing) {
            statusIcon = <Loader2 className='motion-safe:animate-spin' />
            statusLabel = t('Testing')
          } else if (result?.status === 'fail') {
            tone = 'bg-(--status-error)/10 text-destructive'
            statusIcon = <WifiOff />
            statusLabel = t('Unavailable')
          } else if (result?.status === 'ok') {
            tone =
              result.latency >= 1000
                ? 'bg-(--status-slow)/12 text-warning'
                : 'bg-(--status-good)/10 text-success'
            statusIcon = <Signal />
            statusLabel = t('{{ms}} ms', { ms: result.latency })
          }
          const Icon = index ? Server : Globe
          return (
            <div
              key={url}
              className='col-span-full grid min-w-0 grid-cols-subgrid items-center gap-y-1 text-xs @min-[560px]/keys:text-[13px]'
            >
              <span className='text-foreground inline-flex min-w-0 items-center gap-1.5 font-medium [overflow-wrap:anywhere]'>
                <Icon className='text-muted-foreground hidden size-3.5 shrink-0 @min-[325px]/keys:block @min-[560px]/keys:size-4' />
                {index ? t('Backup endpoint') : t('Primary endpoint')}
              </span>
              <button
                type='button'
                className='group/endpoint border-border/80 bg-muted/45 hover:bg-muted/70 hover:border-primary/40 focus-visible:ring-ring order-last col-span-full flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border px-3 text-start transition-colors focus-visible:ring-2 @min-[560px]/keys:order-none @min-[560px]/keys:col-span-1'
                onClick={async () => {
                  if (await copyToClipboard(url)) toast.success(t('Copied'))
                  else toast.error(t('Copy failed'))
                }}
                title={url}
                aria-label={`${t('Copy API URL')} ${url}`}
              >
                <code
                  className='truncate text-xs @min-[560px]/keys:text-[13px]'
                  dir='ltr'
                >
                  {url}
                </code>
                <Copy className='text-muted-foreground group-hover/endpoint:text-primary size-3.5 shrink-0' />
              </button>
              <div
                aria-live='polite'
                aria-atomic='true'
                className='flex min-w-0 text-xs tabular-nums'
              >
                <span
                  className={cn(
                    'inline-flex min-h-7 w-full min-w-0 items-center justify-center gap-1 rounded-md px-1.5 text-center font-medium [overflow-wrap:anywhere] @min-[560px]/keys:min-h-8 @min-[560px]/keys:px-2 [&_svg]:size-3.5 [&_svg]:shrink-0',
                    tone
                  )}
                >
                  {statusIcon}
                  {statusLabel}
                </span>
              </div>
              <Button
                tone='violet'
                type='button'
                size='sm'
                variant='outline'
                className='h-8 gap-1 px-2 text-xs shadow-none @min-[560px]/keys:gap-1.5 @min-[560px]/keys:px-2.5'
                aria-label={`${t('Test')} · ${index ? t('Backup endpoint') : t('Primary endpoint')}`}
                disabled={testing}
                onClick={() => void testEndpoint(url)}
              >
                <Activity />
                {t('Test')}
              </Button>
            </div>
          )
        })}
      </div>
      <ApiKeyIllustration />
    </Card>
  )
}
