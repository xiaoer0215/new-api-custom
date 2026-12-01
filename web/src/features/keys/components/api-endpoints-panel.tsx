import { Copy, Loader2, Server, Zap } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useStatus } from '@/hooks/use-status'
import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'

type Endpoint = { id?: number; url: string; is_default?: boolean }
type TestResult = { status: 'ok' | 'fail'; latency?: number }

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
      .filter((item) => item.url)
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
      const latency = Number(data.latency_ms || 0) || 1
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

  if (endpoints.length === 0) return null

  return (
    <Card
      data-card-hover='false'
      className='border-border/70 hidden max-w-full min-w-0 overflow-hidden shadow-sm sm:block'
    >
      <CardContent className='min-w-0 p-2'>
        <div className='grid max-w-full min-w-0 gap-1.5 lg:grid-cols-2'>
          {endpoints.map((endpoint, index) => {
            const testing = !!testingMap[endpoint.url]
            const result = resultMap[endpoint.url]
            let statusBadge = null
            if (testing) {
              statusBadge = (
                <span className='bg-muted text-muted-foreground inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px]'>
                  <Loader2 className='size-2.5 animate-spin' />
                  {t('Testing...')}
                </span>
              )
            } else if (result?.status === 'ok') {
              statusBadge = (
                <span className='rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600'>
                  {t('{{ms}} ms', { ms: result.latency })}
                </span>
              )
            } else if (result?.status === 'fail') {
              statusBadge = (
                <span className='bg-destructive/10 text-destructive rounded-md px-1.5 py-0.5 text-[10px] font-medium'>
                  {t('Unavailable')}
                </span>
              )
            }

            return (
              <div
                key={endpoint.url}
                className='bg-card hover:border-primary/40 max-w-full min-w-0 overflow-hidden rounded-lg border px-2.5 py-2 transition-colors'
              >
                <div className='flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
                  <div className='flex w-full max-w-full min-w-0 items-center gap-2 overflow-hidden sm:w-auto sm:flex-1'>
                    <div className='bg-primary/10 text-primary grid size-7 shrink-0 place-items-center rounded-md'>
                      <Server className='size-3.5' />
                    </div>
                    <div className='min-w-0 flex-1 overflow-hidden'>
                      <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
                        <span className='text-xs font-semibold'>
                          {index === 0
                            ? t('Primary API endpoint')
                            : t('Backup API endpoint')}
                        </span>
                        {index === 0 ? (
                          <span className='bg-primary/10 text-primary rounded-md px-1.5 py-0.5 text-[10px] font-medium'>
                            {t('Default')}
                          </span>
                        ) : null}
                        {statusBadge}
                      </div>
                      <div className='text-muted-foreground mt-1 block w-full max-w-full min-w-0 overflow-hidden font-mono text-xs text-ellipsis whitespace-nowrap'>
                        {endpoint.url}
                      </div>
                    </div>
                  </div>
                  <div className='grid w-full grid-cols-2 gap-1 sm:flex sm:w-auto sm:shrink-0'>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      className='h-8 justify-center px-2 text-xs sm:h-7'
                      onClick={async () => {
                        const ok = await copyToClipboard(endpoint.url)
                        if (ok) toast.success(t('Copied'))
                      }}
                    >
                      <Copy className='size-3' />
                      {t('Copy')}
                    </Button>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      className='h-8 justify-center px-2 text-xs sm:h-7'
                      disabled={testing}
                      onClick={() => void testEndpoint(endpoint.url)}
                    >
                      {testing ? (
                        <Loader2 className='size-3 animate-spin' />
                      ) : (
                        <Zap className='size-3' />
                      )}
                      {t('Test')}
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
