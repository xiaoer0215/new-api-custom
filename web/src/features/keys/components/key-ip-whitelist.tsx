import { useQuery } from '@tanstack/react-query'
import { History, MapPin, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ControllerRenderProps } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import {
  FormControl,
  FormDescription,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import type { ApiKeyFormValues } from '../lib'

const address = z.union([z.ipv4(), z.ipv6()])
type Candidate = {
  ip: string
  country?: string
  countryCode?: string
  region?: string
  city?: string
  company?: string
  hosting?: boolean
}

const englishRegions = new Intl.DisplayNames('en', {
  type: 'region',
  fallback: 'none',
})
const countryCodes = new Map<string, string>()
for (const first of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  for (const last of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const code = first + last
    const name = englishRegions.of(code)
    if (name) countryCodes.set(name.toLowerCase(), code)
  }
}

async function fetchIPData(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  })
  if (!response.ok) throw new Error('Lookup unavailable')
  return response.json()
}

async function detectIP(signal: AbortSignal): Promise<string> {
  try {
    return address.parse(
      (await fetchIPData('https://api64.ipify.org?format=json', signal)).ip
    )
  } catch (error) {
    if (signal.aborted) throw error
    return address.parse(
      (await fetchIPData('https://api.ipapi.is/', signal)).ip
    )
  }
}

async function lookupIP(ip: string, signal: AbortSignal): Promise<Candidate> {
  const encoded = encodeURIComponent(address.parse(ip))
  const sources = [
    `https://api.ipquery.io/${encoded}`,
    `https://api.ipapi.is/?q=${encoded}`,
    `https://ipinfo.io/${encoded}/json`,
  ]
  const result: Candidate = { ip }
  for (const url of sources) {
    try {
      const data = await fetchIPData(url, signal)
      // Providers may normalize IPv6 notation.
      if (
        address.parse(data.ip) !== ip &&
        !(
          ip.includes(':') &&
          data.ip.includes(':') &&
          new URL(`http://[${ip}]`).hostname ===
            new URL(`http://[${data.ip}]`).hostname
        )
      ) {
        continue
      }
      const location = data.location ?? data
      const risk = data.risk ?? data
      const flags = [
        risk.is_datacenter,
        risk.is_proxy,
        risk.is_vpn,
        risk.is_tor,
      ]
      if (
        flags.includes(true) ||
        /^(hosting|datacenter)$/i.test(data.company?.type ?? '') ||
        /^(hosting|datacenter)$/i.test(data.asn?.type ?? '')
      ) {
        result.hosting = true
      } else if (flags.every((value) => value === false)) {
        result.hosting ??= false
      }
      result.country ||= location.country
      result.countryCode ||=
        location.country_code ??
        (/^[A-Z]{2}$/.test(location.country)
          ? location.country
          : countryCodes.get(location.country?.toLowerCase()))
      result.region ||= location.state || location.region
      result.city ||= location.city
      result.company ||=
        data.isp?.org ||
        data.isp?.isp ||
        (typeof data.company === 'string'
          ? data.company
          : data.company?.name) ||
        data.org
      if (result.country && result.company && result.hosting !== undefined) {
        break
      }
    } catch (error) {
      if (signal.aborted) throw error
    }
  }
  return result
}

export function KeyIPWhitelist({
  field,
}: {
  field: ControllerRenderProps<ApiKeyFormValues, 'allow_ips'>
}) {
  const { t, i18n } = useTranslation()
  const userID = useAuthStore((state) => state.auth.user?.id)
  const [selectedIP, setSelectedIP] = useState('')
  const details = useQuery({
    queryKey: ['key-ip-metadata', selectedIP],
    enabled: !!selectedIP,
    staleTime: 300000,
    queryFn: ({ signal }) => lookupIP(selectedIP, signal),
  })
  const candidate = details.data
  const countryCode = candidate?.countryCode?.toUpperCase() ?? ''
  const country = /^[A-Z]{2}$/.test(countryCode)
    ? new Intl.DisplayNames(toIntlLocale(i18n.language), { type: 'region' }).of(
        countryCode
      )
    : candidate?.country
  const region =
    candidate?.region === 'Guangdong' ? t('Guangdong') : candidate?.region
  const city = candidate?.city === 'Shenzhen' ? t('Shenzhen') : candidate?.city
  const company = /^CHINANET Guangdong province network$/i.test(
    candidate?.company ?? ''
  )
    ? t('China Telecom Guangdong')
    : candidate?.company
  const location = [...new Set([country, region, city].filter(Boolean))].join(
    ' '
  )
  const [showRecent, setShowRecent] = useState(false)
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!candidate || !seconds) return
    const timer = window.setTimeout(() => setSeconds(seconds - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [candidate, seconds])
  const current = useQuery({
    queryKey: ['browser-ip-details'],
    enabled: false,
    retry: false,
    queryFn: ({ signal }) => detectIP(signal),
  })
  const recent = useQuery({
    queryKey: ['recent-token-ips', userID],
    enabled: !!userID && showRecent,
    queryFn: async ({ signal }) => {
      const { data } = await api.get('/api/token/recent-ips', { signal })
      if (!data.success) throw new Error('History unavailable')
      return z
        .array(z.object({ ip: address, uses: z.number() }))
        .parse(data.data)
    },
  })
  return (
    <FormItem>
      <div className='flex flex-wrap items-center justify-between gap-x-2 gap-y-1'>
        <FormLabel>{t('IP whitelist')}</FormLabel>
        <div className='flex flex-wrap items-center gap-3'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-primary hover:text-primary h-5 gap-1 px-0 text-xs font-normal hover:bg-transparent hover:underline'
            disabled={current.isFetching}
            onClick={async () => {
              setSelectedIP('')
              const result = await current.refetch()
              if (result.isSuccess) {
                setSeconds(2)
                setSelectedIP(result.data)
              }
            }}
          >
            <MapPin aria-hidden className='size-3.5' />
            {t('Add my IP')}
          </Button>
          <Button
            type='button'
            size='sm'
            className='text-primary hover:text-primary h-5 gap-1 px-0 text-xs font-normal hover:bg-transparent hover:underline'
            variant='ghost'
            aria-expanded={showRecent}
            onClick={() => setShowRecent(!showRecent)}
          >
            <History aria-hidden className='size-3.5' />
            {t('Frequent IPs')}
          </Button>
        </div>
      </div>
      <FormControl>
        <Textarea
          {...field}
          className='min-h-[84px] resize-y text-[13px]'
          rows={3}
          placeholder={t('e.g. 192.0.2.0/24 or 2001:db8::1')}
        />
      </FormControl>
      {showRecent && (
        <div className='grid gap-1.5 text-xs'>
          <span>
            {t('Most frequent site visit IPs in the last 30 days (up to 5)')}
          </span>
          <div className='text-muted-foreground flex flex-wrap gap-1.5'>
            {recent.data?.map((row) => (
              <Button
                type='button'
                key={row.ip}
                variant='outline'
                size='sm'
                disabled={current.isFetching}
                onClick={() => {
                  setSeconds(2)
                  setSelectedIP(row.ip)
                  setShowRecent(false)
                }}
              >
                {row.ip} · ×{row.uses}
              </Button>
            ))}
            {recent.isLoading && t('Loading...')}
            {recent.isError && t('Failed to load')}
            {recent.isSuccess && !recent.data.length && t('No data')}
          </div>
        </div>
      )}
      {current.isError && (
        <p role='alert' className='text-destructive text-xs'>
          {t('Could not get your IP address')}
        </p>
      )}
      {selectedIP && details.isLoading && (
        <p role='status'>{t('Loading...')}</p>
      )}
      {candidate && (
        <div
          className='bg-muted/40 grid gap-2 rounded-md border p-3 text-sm'
          aria-live='polite'
        >
          <strong className='break-words'>
            {[candidate.ip, location, company].filter(Boolean).join(' · ')}
          </strong>
          {!location && (
            <p className='text-muted-foreground text-xs'>
              {t('Location unavailable')}
            </p>
          )}
          {candidate.hosting === undefined && (
            <p className='text-muted-foreground text-xs'>
              {t('Network type unknown')}
            </p>
          )}
          {candidate.hosting && (
            <p className='text-destructive flex items-start gap-2'>
              <TriangleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
              {t(
                'This IP may belong to a data center or proxy. Adding the wrong IP can block your API requests.'
              )}
            </p>
          )}
          <p>
            {t(
              'Confirm that your API requests use this IP, especially when using a proxy or VPN.'
            )}
          </p>
          <div className='flex flex-wrap items-center gap-2'>
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => setSelectedIP('')}
            >
              {t('Cancel')}
            </Button>
            <Button
              type='button'
              size='sm'
              className='order-first'
              disabled={seconds > 0}
              onClick={() => {
                const value = field.value?.trimEnd() ?? ''
                if (!value.split(/\s+/).includes(candidate.ip)) {
                  field.onChange(
                    [value, candidate.ip].filter(Boolean).join('\n')
                  )
                }
                setSelectedIP('')
              }}
            >
              {t('Use this IP')}
              {seconds > 0 && ` (${seconds})`}
            </Button>
          </div>
        </div>
      )}
      <FormDescription className='text-xs'>
        {t('One IP or CIDR per line. Leave empty to allow all sources.')}
      </FormDescription>
      <FormMessage />
    </FormItem>
  )
}
