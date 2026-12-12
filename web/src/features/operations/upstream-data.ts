import { getChannels } from '@/features/channels/api'
import {
  CHANNEL_TYPE_NEW_API,
  CHANNEL_TYPE_SUB2API,
} from '@/features/channels/constants'
import { parseChannelSettings } from '@/features/channels/lib/channel-utils'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export interface SitePreferences {
  turnstile: boolean
  sync_announcements: boolean
  tags: string
  notes: string
}

export interface UpstreamAccount {
  preferences?: SitePreferences
  id: number
  name: string
  remark: string
  kind: string
  origin?: string
  limits?: {
    name: string | Record<string, string>
    used: number
    limit: number
    unit?: string
    resetAt?: number
  }[]
  status: string
  read_at: number
  amount: number | null
  unlimited: boolean
  unit: string
  rate: number | null
  windows: number
}
export interface UpstreamSample {
  channel_name?: string
  group_name?: string
  origin?: string
  channel_id: number
  sampled_at: number
  amount: number | null
  unit: string
  rate: number | null
}
export const monitorPath = '/api/channel/upstream-monitor'
export const sitesPath = '/api/channel/upstream-sites'
export type IndependentSite = Pick<
  UpstreamAccount,
  'id' | 'kind' | 'origin' | 'name'
>
export function asSiteAccount(site: IndependentSite): UpstreamAccount {
  return {
    ...site,
    remark: '',
    status: 'pending',
    read_at: 0,
    amount: null,
    unlimited: false,
    unit: 'USD',
    rate: null,
    windows: 0,
  }
}
export async function getMonitor(enabled: boolean) {
  if (!enabled) {
    const accounts: UpstreamAccount[] = []
    const seen = new Set<number>()
    for (let page = 1; ; page++) {
      const { data } = requireServerSuccess(
        await getChannels({ p: page, page_size: 100, id_sort: true })
      )
      if (!data) throw new Error('Missing channel list')
      const before = accounts.length
      for (const c of data.items) {
        if (seen.has(c.id)) continue
        seen.add(c.id)
        const protocol = parseChannelSettings(c.setting).balance_query_method
        let kind = ''
        if (!c.channel_info?.is_multi_key) {
          if (protocol === 'sub2api' || protocol === 'newapi') kind = protocol
          else if (c.type === CHANNEL_TYPE_NEW_API) kind = 'newapi'
          else if (c.type === CHANNEL_TYPE_SUB2API) kind = 'sub2api'
        }
        const d = c.balance_detail
        let status = kind ? 'pending' : 'unsupported'
        if (d?.error) status = 'failed'
        else if (c.balance_updated_time) {
          status =
            Date.now() / 1000 - c.balance_updated_time > 86400 ? 'stale' : 'ok'
        }
        let amount = c.balance_updated_time ? c.balance : null
        if (d) amount = d.amount ?? null
        let origin: string | undefined
        if (c.base_url && URL.canParse(c.base_url)) {
          const url = new URL(c.base_url)
          if (url.protocol === 'https:' && !url.username && !url.password) {
            origin = url.origin
          }
        }
        accounts.push({
          id: c.id,
          name: c.name,
          remark: c.remark,
          kind,
          origin,
          read_at: c.balance_updated_time,
          amount,
          unit: d?.currency || 'USD',
          unlimited: !!d?.unlimited,
          windows: d?.windows?.length ?? 0,
          rate: null,
          status,
        })
      }
      if (accounts.length >= data.total || accounts.length === before) break
    }
    return { accounts, samples: [] as UpstreamSample[], rules: [], acks: [] }
  }
  const { data } = await api.get(monitorPath)
  const result = requireServerSuccess(data)?.data
  if (!Array.isArray(result?.accounts) || !Array.isArray(result?.samples)) {
    throw new Error('Invalid upstream monitor response')
  }
  // Keep current key-rate observations separate from configured monitor ratios.
  const samples: UpstreamSample[] = result.samples.map((s: UpstreamSample) => ({
    ...s,
    rate: null,
  }))
  for (const r of result.observed_rates ?? []) {
    samples.push({ ...r, amount: null, unit: '' })
  }
  result.samples = samples.sort((a, b) => a.sampled_at - b.sampled_at)
  return result as {
    accounts: UpstreamAccount[]
    samples: UpstreamSample[]
    rules: {
      channel_id: number
      threshold: number
      unit: string
      enabled: boolean
    }[]
    acks: { channel_id: number; read_at: number }[]
  }
}
export async function upstreamAction<T>(
  id: number,
  operation: string,
  body: object = {}
): Promise<T> {
  const { data } = await api.post(`${monitorPath}/${id}/${operation}`, body, {
    skipErrorHandler: true,
  })
  return requireServerSuccess(data).data
}

export function beijingDay(seconds: number) {
  return new Date((seconds + 8 * 3600) * 1000).toISOString().slice(0, 10)
}

export function summarizeSamples(samples: UpstreamSample[]) {
  const previous = new Map<number, UpstreamSample>()
  const byDay = new Map<
    string,
    { day: string; unit: string; spend: number; balance: number }
  >()
  const closingAmounts = new Map<string, Map<number, number>>()
  const lastRates = new Map<number, number>()
  const changes = []
  for (const sample of samples) {
    const last = previous.get(sample.channel_id)
    if (sample.rate != null) {
      const from = lastRates.get(sample.channel_id)
      if (from != null && from !== sample.rate) {
        changes.push({ ...sample, from })
      }
      lastRates.set(sample.channel_id, sample.rate)
      if (sample.amount == null && !sample.unit) continue
    }
    previous.set(sample.channel_id, sample)
    if (sample.amount == null) continue
    const day = beijingDay(sample.sampled_at)
    const key = `${day}:${sample.unit}`
    if (
      last &&
      last.unit !== sample.unit &&
      beijingDay(last.sampled_at) === day
    ) {
      const oldKey = `${day}:${last.unit}`
      const oldAmounts = closingAmounts.get(oldKey)
      const oldGroup = byDay.get(oldKey)
      if (oldGroup && oldAmounts) {
        oldGroup.balance -= oldAmounts.get(sample.channel_id) ?? 0
        oldAmounts.delete(sample.channel_id)
      }
    }
    const group = byDay.get(key) ?? {
      day,
      unit: sample.unit,
      spend: 0,
      balance: 0,
    }
    const amounts = closingAmounts.get(key) ?? new Map<number, number>()
    group.balance += sample.amount - (amounts.get(sample.channel_id) ?? 0)
    if (last?.amount != null && last.unit === sample.unit) {
      group.spend += Math.max(0, last.amount - sample.amount)
    }
    amounts.set(sample.channel_id, sample.amount)
    closingAmounts.set(key, amounts)
    byDay.set(key, group)
  }
  return { days: [...byDay.values()], changes: changes.reverse() }
}

export function exportAccounts(rows: UpstreamAccount[], headers: string[]) {
  const cells = (values: (string | number | null)[]) =>
    values
      .map((value) => {
        let text = String(value ?? '')
        if (typeof value === 'string' && /^[\s]*[=+@-]/.test(text)) {
          text = `'${text}`
        }
        return `"${text.replaceAll('"', '""')}"`
      })
      .join(',')
  const lines = [
    cells(headers),
    ...rows.map((row) =>
      cells([
        row.id,
        row.name,
        row.kind,
        row.amount,
        row.unit,
        row.rate,
        row.read_at ? new Date(row.read_at * 1000).toISOString() : '',
      ])
    ),
  ]
  const url = URL.createObjectURL(
    new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8',
    })
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'upstream-monitor.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
