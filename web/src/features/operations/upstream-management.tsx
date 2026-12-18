import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  CircleCheck,
  CircleAlert,
  ExternalLink,
  LoaderCircle,
  Plus,
} from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { getDomainWithoutSuffix } from 'tldts'

import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { updateChannelBalance } from '@/features/channels/api'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { UpstreamCredentialsDialog } from './upstream-credentials-dialog'
import {
  asSiteAccount,
  sitesPath,
  type IndependentSite,
  type SitePreferences,
  monitorPath,
  upstreamAction,
  type UpstreamAccount,
} from './upstream-data'
import { connectionOptions, useSiteConnection } from './use-site-connection'

type SiteKey = {
  id: number
  name: string
  status: string
  group_name?: string
  quota: number
  remain_quota?: number
  unlimited_quota?: boolean
  key_masked?: string
  expires_at?: string
  group_ratio?: number
  quota_used: number
  ip_whitelist?: string[]
  ip_blacklist?: string[]
  rate_limit_5h: number
  rate_limit_1d: number
  rate_limit_7d: number
}
type KeyPage = {
  items: SiteKey[]
  total: number
}
const formatRate = (rate: number | null | undefined) =>
  rate == null ? '—' : `×${rate}`
type Methods = { methods: { type: string; name: string }[] }
type Plans = Methods & {
  plans: {
    id: string
    name: string
    price: number
    currency: string
    payment_methods?: string[]
  }[]
}
type Operation = { name: string; label: string; body: Record<string, unknown> }
const field = (form: FormData, key: string) =>
  String(form.get(key) ?? '').trim()

function siteName(a: UpstreamAccount) {
  if (a.id < 0 || !a.origin) return a.name
  try {
    const host = new URL(a.origin).hostname
    return getDomainWithoutSuffix(host, { allowPrivateDomains: true }) || host
  } catch {
    return a.name
  }
}
function SiteConnection({
  site,
  enabled,
  configure,
  report,
}: {
  site: UpstreamAccount
  enabled: boolean
  configure: () => void
  report: (message: string, failed: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const connection = useSiteConnection(site, enabled)
  const { data } = connection
  const verification = useMutation({
    mutationFn: () =>
      upstreamAction(site.id, 'verify', { origin: site.origin }),
    retry: false,
    onSuccess: () => {
      report(t('Connection successful'), false)
      void connection.refetch()
    },
    onError: (err) => {
      report(getServerErrorMessage(err), true)
      void connection.refetch()
    },
  })
  let status = t('Not logged in')
  if (connection.isPending) status = t('Loading...')
  if (connection.isError) status = getServerErrorMessage(connection.error)
  if (data?.connected === true) status = t('Signed in')
  if (data?.connected === null) status = t('Configured')
  if (data?.connected === false && data.last_login_at) status = t('Expired')
  const canVerify = data?.connected === true || data?.connected === null
  return (
    <div className='flex flex-wrap items-center justify-between gap-2'>
      <div className='min-w-0 text-xs leading-5 whitespace-normal'>
        <p>
          <span
            className={
              data?.connected ? 'text-success' : 'text-muted-foreground'
            }
          >
            {status}
          </span>
          {!!data?.user_id && <span> · UID #{data.user_id}</span>}
        </p>
        {!!data?.last_login_at && (
          <p className='text-muted-foreground'>
            {t('Last Login')} ·{' '}
            {new Date(data.last_login_at * 1000).toLocaleString(
              toIntlLocale(i18n.language)
            )}
          </p>
        )}
        {data?.check_error_key && (
          <p className='text-destructive break-words'>
            {t(data.check_error_key)}
          </p>
        )}
      </div>
      <Button
        tone='violet'
        size='sm'
        variant='outline'
        disabled={
          !enabled ||
          connection.isPending ||
          verification.isPending ||
          !site.origin
        }
        onClick={() => (canVerify ? verification.mutate() : configure())}
      >
        {verification.isPending && <LoaderCircle className='animate-spin' />}
        {canVerify ? t('Test Connection') : t('Login')}
      </Button>
    </div>
  )
}
function SiteCount({
  site,
  tab,
  enabled,
}: {
  site: UpstreamAccount
  tab: string
  enabled: boolean
}) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const owner = useAuthStore((s) => s.auth.user?.id)
  const conn = useSiteConnection(site, enabled)
  const connected = !!conn.data?.connected
  const allowed =
    connected ||
    (tab === 'groups' && site.id > 0) ||
    (site.kind === 'newapi' && tab === 'announcements')
  const count = useQuery({
    queryKey: [
      'upstream-site',
      owner,
      site.id,
      site.kind,
      site.origin,
      'count',
      tab,
      connected,
      site.preferences?.sync_announcements,
    ],
    enabled: enabled && !conn.isPending && allowed,
    retry: false,
    staleTime: 30000,
    queryFn: async () => {
      const body = { origin: site.origin }
      if (tab === 'groups') {
        if (site.id < 0) {
          return (await upstreamAction<unknown[]>(site.id, 'groups', body))
            .length
        }
        if (connected && site.kind !== 'newapi') {
          try {
            const rows = await upstreamAction<unknown[]>(
              site.id,
              'groups',
              body
            )
            if (rows.length) return rows.length
          } catch {
            /* use channel groups */
          }
        }
        const response = await api.get(`${monitorPath}/${site.id}/groups`, {
          skipErrorHandler: true,
        })
        return (requireServerSuccess(response.data).data as unknown[]).length
      }
      if (tab === 'announcements') {
        const auto = site.preferences?.sync_announcements === true
        let items: unknown[]
        try {
          items = await upstreamAction<unknown[]>(
            site.id,
            auto ? 'sync-announcements' : 'announcements',
            body
          )
        } catch (error) {
          if (!auto) throw error
          items = await upstreamAction<unknown[]>(
            site.id,
            'announcements',
            body
          )
        }
        cache.setQueryData(
          [
            'upstream-site',
            owner,
            site.id,
            site.kind,
            site.origin,
            'announcements',
          ],
          items
        )
        return items.length
      }
      return (
        await upstreamAction<KeyPage>(site.id, 'keys', { ...body, page: 1 })
      ).total
    },
  })
  const unit = {
    groups: t('Groups'),
    keys: t('API Keys'),
    announcements: t('Announcements'),
  }[tab]
  if (!allowed && !conn.isSuccess) {
    return <span>{conn.isError ? t('Failed to load') : t('Loading...')}</span>
  }
  if (!allowed && conn.data?.check_error_key) {
    return <span>{t(conn.data.check_error_key)}</span>
  }
  return (
    <span className='text-muted-foreground text-sm'>
      {allowed
        ? `${unit} · ${
            count.data ?? (count.isError ? t('Failed to load') : '…')
          }`
        : t('Sign in required')}
    </span>
  )
}
export function UpstreamManagement({
  tab,
  accounts,
  enabled,
}: {
  tab: string
  accounts: UpstreamAccount[]
  enabled: boolean
}) {
  const { t, i18n } = useTranslation()
  const cache = useQueryClient()
  const [page, setPage] = useState(1)
  const [report, setReport] = useState<{
    site: UpstreamAccount
    message: string
    failed: boolean
  } | null>(null)
  const [credentialsID, setCredentialsID] = useState<number | null>(null)
  const owner = useAuthStore((s) => s.auth.user?.id)
  const [removing, setRemoving] = useState<UpstreamAccount | null>(null)
  const independent = useQuery({
    queryKey: ['upstream-sites', owner],
    enabled: enabled && !!owner,
    retry: false,
    queryFn: async () => {
      const response = await api.get(sitesPath, { skipErrorHandler: true })
      const rows: IndependentSite[] = requireServerSuccess(response.data).data
      return rows.map(asSiteAccount)
    },
  })
  const remove = useMutation({
    mutationFn: (a: UpstreamAccount) =>
      upstreamAction(a.id, 'delete-site', {
        origin: a.origin,
        confirmed: true,
      }),
    onSuccess: (_, a) => {
      cache.removeQueries({ queryKey: ['upstream-site', owner, a.id] })
      void cache.invalidateQueries({ queryKey: ['upstream-sites', owner] })
      setRemoving(null)
    },
    onError: (err) => toast.error(getServerErrorMessage(err)),
  })
  const manual = independent.data ?? []
  const preferences = useQuery({
    queryKey: ['upstream-site-preferences', owner],
    enabled: enabled && !!owner,
    retry: false,
    queryFn: async () => {
      const { data } = await api.get('/api/channel/upstream-site-preferences', {
        skipErrorHandler: true,
      })
      const rows: (SitePreferences & { id: number; binding: string })[] =
        requireServerSuccess(data).data
      return new Map(rows.map((row) => [row.id, row]))
    },
  })
  const balances = useQueries({
    queries: manual.map((a) => ({
      queryKey: ['upstream-site', owner, a.id, a.kind, a.origin, 'balance'],
      enabled: enabled && tab === 'channels',
      retry: false,
      queryFn: () =>
        upstreamAction<{ amount: number; read_at: number }>(a.id, 'balance', {
          origin: a.origin,
        }),
    })),
  })
  const manualSites = manual.map((a, i) => ({ ...a, ...balances[i].data }))
  const balance = useMutation({
    mutationFn: async (id: number) =>
      requireServerSuccess(await updateChannelBalance(id)),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['upstream-monitor'] })
      toast.success(t('Success'))
    },
  })
  const supportedMembers = accounts.filter(
    (a) => a.kind === 'newapi' || a.kind === 'sub2api'
  )
  const members = [
    ...manualSites,
    ...(tab === 'channels' ? accounts : supportedMembers),
  ].map((a) => {
    const prefs = preferences.data?.get(a.id)
    return prefs && prefs.binding === `${a.kind} ${a.origin}`
      ? { ...a, preferences: prefs }
      : a
  })
  const bySite = new Map<string, UpstreamAccount[]>()
  for (const a of members) {
    const k = a.id < 0 ? String(a.id) : a.origin || String(a.id)
    const list = bySite.get(k) ?? []
    list.push(a)
    bySite.set(k, list)
  }
  const [memberIds, setMemberIds] = useState<Record<string, number>>({})
  const groupedMembers = [...bySite.values()]
    .filter((list) => list.length > 1)
    .flat()
    .filter((a) => !!a.kind)
  const connections = useQueries({
    queries: groupedMembers.map((a) => connectionOptions(a, owner, enabled)),
  })
  const linkedIds = new Set(
    groupedMembers
      .filter(
        (_, i) =>
          connections[i].data?.connected === true ||
          connections[i].data?.connected === null
      )
      .map((a) => a.id)
  )
  const sites = Array.from(bySite.entries(), ([key, list]) => {
    const a =
      list.find((r) => r.id === memberIds[key]) ??
      list.find((r) => linkedIds.has(r.id)) ??
      list.find((r) => !!r.kind) ??
      list[0]
    return { ...a, name: siteName(a) }
  })
  const refreshed = useRef(new Set<number>())
  useEffect(() => {
    if (tab !== 'channels') {
      refreshed.current.clear()
      return
    }
    if (!enabled) return
    const pending = supportedMembers.filter((a) => !refreshed.current.has(a.id))
    for (const a of pending) refreshed.current.add(a.id)
    if (pending.length) {
      void (async () => {
        for (const a of pending) {
          try {
            requireServerSuccess(await updateChannelBalance(a.id))
          } catch {
            /* Keep last verified balance. */
          }
        }
        await cache.invalidateQueries({ queryKey: ['upstream-monitor'] })
      })()
    }
  }, [supportedMembers, enabled, tab, cache])
  const overviewTab = ['groups', 'announcements', 'keys'].includes(tab)
  const [expanded, setExpanded] = useState<string | null>(null)
  const chooseMember = (a: UpstreamAccount, id: number) =>
    setMemberIds((prev) => ({
      ...prev,
      [a.origin || String(a.id)]: id,
    }))
  const siblings = (a: UpstreamAccount) =>
    bySite.get(a.id < 0 ? String(a.id) : a.origin || String(a.id)) ?? [a]
  const memberSelect = (a: UpstreamAccount) =>
    siblings(a).length > 1 && (
      <NativeSelect
        aria-label={t('Channel')}
        value={a.id}
        onChange={(e) => chooseMember(a, Number(e.target.value))}
      >
        {siblings(a).map((m) => (
          <option key={m.id} value={m.id}>
            #{m.id} {m.name}
          </option>
        ))}
      </NativeSelect>
    )

  const [selected, setSelected] = useState(0)
  const [filter, setFilter] = useState('')
  const [platform, setPlatform] = useState('')
  const filteredSites = sites.filter(
    (s) =>
      (!platform || s.kind === platform) &&
      [
        s.name,
        s.origin,
        s.preferences?.tags,
        s.preferences?.notes,
        ...siblings(s).map((a) => `#${a.id} ${a.name}`),
      ]
        .join(' ')
        .toLowerCase()
        .includes(filter.trim().toLowerCase())
  )
  const site = sites.find((r) => r.id === selected) ?? sites[0]
  const editingSite =
    credentialsID === 0
      ? asSiteAccount({ id: 0, kind: platform || 'sub2api', name: '' })
      : members.find((row) => row.id === credentialsID)
  const pages = Math.max(1, Math.ceil(filteredSites.length / 20))
  const visiblePage = Math.min(page, pages)
  return (
    <div className='space-y-4'>
      {independent.isError && (
        <p role='alert' className='text-destructive text-sm'>
          {getServerErrorMessage(independent.error)}
        </p>
      )}
      {preferences.isError && (
        <p role='alert' className='text-destructive text-sm'>
          {getServerErrorMessage(preferences.error)}
        </p>
      )}
      {tab === 'channels' && (
        <>
          <div className='flex flex-wrap justify-between gap-2'>
            <Input
              className='sm:w-64'
              placeholder={t('Search channels')}
              value={filter}
              onChange={(e) => {
                setPage(1)
                setFilter(e.target.value)
              }}
            />
            <div className='flex flex-wrap gap-2'>
              <NativeSelect
                aria-label={t('Platform')}
                value={platform}
                onChange={(e) => {
                  setPage(1)
                  setPlatform(e.target.value)
                }}
              >
                <option value=''>{t('All platforms')}</option>
                <option value='sub2api'>Sub2API</option>
                <option value='newapi'>New API</option>
              </NativeSelect>
              <Button variant='outline' render={<Link to='/channels' />}>
                {t('Manage channels')}
              </Button>
              <Button disabled={!enabled} onClick={() => setCredentialsID(0)}>
                <Plus aria-hidden='true' />
                {t('Add upstream')}
              </Button>
            </div>
          </div>
          {report &&
            filteredSites.some(
              (s) =>
                s.id === report.site.id &&
                s.origin === report.site.origin &&
                s.kind === report.site.kind
            ) && (
              <div
                role={report.failed ? 'alert' : 'status'}
                className={
                  report.failed
                    ? 'text-destructive border-destructive/20 bg-destructive/5 flex items-center gap-2 rounded-md border p-3 text-sm'
                    : 'text-success flex items-center gap-2 rounded-md border border-(--status-good)/25 bg-(--status-good)/5 p-3 text-sm'
                }
              >
                {report.failed ? (
                  <CircleAlert className='size-4 shrink-0' />
                ) : (
                  <CircleCheck className='size-4 shrink-0' />
                )}
                <span className='min-w-0 break-words'>
                  {report.site.id > 0 ? `#${report.site.id}` : report.site.name}{' '}
                  · {report.site.origin} · {report.message}
                </span>
              </div>
            )}
          <div className='overflow-hidden rounded-lg border'>
            <Table className='max-lg:block'>
              <TableHeader className='max-lg:hidden'>
                <TableRow>
                  {[
                    'Upstream channel',
                    'Session',
                    'Balance',
                    'Last balance update',
                    'Actions',
                  ].map((l) => (
                    <TableHead key={l}>{t(l)}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody className='max-lg:block'>
                {filteredSites
                  .slice((visiblePage - 1) * 20, visiblePage * 20)
                  .map((s) => (
                    <TableRow
                      key={s.id}
                      className='max-lg:grid max-lg:gap-2 max-lg:p-3'
                    >
                      <TableCell className='max-lg:p-0'>
                        <div className='flex flex-wrap items-center gap-2'>
                          <strong className='break-all whitespace-normal'>
                            {s.name}
                          </strong>
                          <span className='bg-muted rounded px-1.5 py-0.5 text-xs'>
                            {s.kind === 'newapi' && 'New API'}
                            {s.kind === 'sub2api' && 'Sub2API'}
                            {!s.kind && t('Configuration required')}
                          </span>
                        </div>
                        <p className='text-muted-foreground text-xs break-all whitespace-normal'>
                          {s.origin}
                        </p>
                        {s.preferences?.tags && (
                          <div className='mt-1 flex max-w-72 flex-wrap gap-1'>
                            {s.preferences.tags.split(',').map((tag) => (
                              <span
                                key={tag}
                                className='bg-muted rounded px-1.5 text-xs break-all whitespace-normal'
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        {s.preferences?.notes && (
                          <p
                            className='text-muted-foreground mt-1 max-w-72 truncate text-xs'
                            title={s.preferences.notes}
                          >
                            {s.preferences.notes}
                          </p>
                        )}
                        {memberSelect(s)}
                      </TableCell>
                      <TableCell className='max-lg:p-0'>
                        {s.kind ? (
                          <SiteConnection
                            site={s}
                            enabled={enabled}
                            configure={() => setCredentialsID(s.id)}
                            report={(message, failed) =>
                              setReport({ site: s, message, failed })
                            }
                          />
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell className='max-lg:p-0'>
                        <span className='text-muted-foreground me-2 lg:hidden'>
                          {t('Balance')}
                        </span>
                        {s.unlimited && t('Unlimited')}
                        {!s.unlimited &&
                          (s.amount == null
                            ? '—'
                            : `${s.amount.toLocaleString(toIntlLocale(i18n.language))} ${s.unit}`)}
                      </TableCell>
                      <TableCell className='max-lg:p-0'>
                        <span className='text-muted-foreground me-2 lg:hidden'>
                          {t('Last balance update')}
                        </span>
                        {s.read_at
                          ? new Date(s.read_at * 1000).toLocaleString(
                              toIntlLocale(i18n.language)
                            )
                          : '—'}
                      </TableCell>
                      <TableCell className='max-lg:p-0'>
                        <div className='flex flex-wrap gap-1'>
                          {!s.kind && (
                            <Button
                              size='sm'
                              variant='outline'
                              render={<Link to='/channels' />}
                            >
                              {t('Configure')}
                            </Button>
                          )}
                          {!!s.kind && (
                            <>
                              <Button
                                variant='outline'
                                size='sm'
                                disabled={!enabled}
                                onClick={() => setCredentialsID(s.id)}
                              >
                                {t('Credentials')}
                              </Button>
                              <Button
                                variant='ghost'
                                size='sm'
                                disabled={
                                  !enabled ||
                                  (s.id < 0
                                    ? balances[
                                        manual.findIndex((a) => a.id === s.id)
                                      ]?.isFetching
                                    : balance.isPending)
                                }
                                onClick={() => {
                                  if (s.id > 0) return balance.mutate(s.id)
                                  void balances[
                                    manual.findIndex((a) => a.id === s.id)
                                  ]
                                    .refetch()
                                    .then((result) => {
                                      if (result.error) {
                                        toast.error(
                                          getServerErrorMessage(result.error)
                                        )
                                      } else toast.success(t('Success'))
                                    })
                                }}
                              >
                                {t('Read now')}
                              </Button>
                              {s.id < 0 && (
                                <Button
                                  tone='danger'
                                  variant='ghost'
                                  size='sm'
                                  disabled={!enabled}
                                  onClick={() => setRemoving(s)}
                                >
                                  {t('Delete')}
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                {filteredSites.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5}>{t('No channels found')}</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <div className='flex flex-wrap items-center justify-between gap-2 border-t p-3 text-sm'>
              <span>
                {t('Total')} {filteredSites.length}
              </span>
              <div className='flex items-center gap-2'>
                <Button
                  size='sm'
                  variant='ghost'
                  disabled={visiblePage <= 1}
                  onClick={() => setPage(visiblePage - 1)}
                >
                  {t('Previous')}
                </Button>
                <span>
                  {visiblePage} / {pages}
                </span>
                <Button
                  size='sm'
                  variant='ghost'
                  disabled={visiblePage >= pages}
                  onClick={() => setPage(visiblePage + 1)}
                >
                  {t('Next')}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
      {overviewTab && (
        <div className='divide-y rounded-lg border'>
          {sites.map((s) => (
            <div className='p-3' key={`${s.kind} ${s.origin}${s.id}`}>
              <div className='flex flex-wrap items-center gap-3'>
                <div className='min-w-0 flex-1'>
                  <strong>{s.name}</strong>
                  <p className='text-muted-foreground text-sm break-all'>
                    {s.origin}
                  </p>
                </div>
                {memberSelect(s)}
                <SiteCount site={s} tab={tab} enabled={enabled} />
                <Button
                  size='sm'
                  variant='outline'
                  onClick={() =>
                    setExpanded(expanded === tab + s.id ? null : tab + s.id)
                  }
                >
                  {expanded === tab + s.id ? t('Close') : t('View')}
                </Button>
              </div>
              {expanded === tab + s.id && (
                <div className='mt-3'>
                  <SitePanel
                    site={s}
                    tab={tab}
                    enabled={enabled}
                    onConfigure={() => setCredentialsID(s.id)}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {!overviewTab && tab !== 'channels' && (
        <NativeSelect
          className='w-full sm:w-64'
          aria-label={t('Upstream channel')}
          value={site?.id ?? ''}
          onChange={(e) => setSelected(Number(e.target.value))}
        >
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.kind === 'newapi' ? 'New API' : 'Sub2API'}
            </option>
          ))}
        </NativeSelect>
      )}
      {removing && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !remove.isPending) setRemoving(null)
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {t('Delete')} · {removing.name}
              </DialogTitle>
            </DialogHeader>
            <p className='text-muted-foreground text-sm break-all'>
              {removing.origin}
            </p>
            <DialogFooter>
              <Button
                variant='outline'
                disabled={remove.isPending}
                onClick={() => setRemoving(null)}
              >
                {t('Cancel')}
              </Button>
              <Button
                variant='destructive'
                disabled={remove.isPending}
                onClick={() => remove.mutate(removing)}
              >
                {t('Delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {editingSite &&
        (credentialsID === 0 || !owner || preferences.isSuccess) && (
          <UpstreamCredentialsDialog
            key={JSON.stringify([
              owner,
              editingSite.id,
              editingSite.kind,
              editingSite.origin,
            ])}
            site={editingSite}
            enabled={enabled}
            onClose={() => {
              setReport(null)
              setCredentialsID(null)
            }}
            onConnected={(connectedSite, loggedIn) => {
              setReport({
                site: connectedSite,
                message: loggedIn ? t('Connection successful') : t('Success'),
                failed: false,
              })
              if (connectedSite.id > 0) {
                chooseMember(connectedSite, connectedSite.id)
              }
              if (credentialsID === 0) {
                setPage(1)
                setFilter('')
                setPlatform('')
              }
              setCredentialsID(null)
            }}
          />
        )}
      {site && tab !== 'channels' && !overviewTab && (
        <fieldset disabled={!enabled} className='min-w-0'>
          <SitePanel
            key={tab + site.id}
            site={site}
            tab={tab}
            enabled={enabled}
            onConfigure={() => setCredentialsID(site.id)}
          />
        </fieldset>
      )}
      {!site && tab !== 'channels' && (
        <Card className='text-muted-foreground p-4'>
          {t(
            'Configure a Sub2API or New API balance protocol in channel settings.'
          )}
        </Card>
      )}
    </div>
  )
}

function SitePanel({
  site,
  tab,
  enabled,
  onConfigure,
}: {
  site: UpstreamAccount
  tab: string
  enabled: boolean
  onConfigure?: () => void
}) {
  const { t, i18n } = useTranslation(),
    cache = useQueryClient()
  const [page, setPage] = useState(1),
    [search, setSearch] = useState(''),
    [billing, setBilling] = useState(
      site.kind === 'newapi' ? 'redeem' : 'recharge'
    )
  const [pending, setPending] = useState<Operation | null>(null),
    [payment, setPayment] = useState<{
      pay_url?: string
      qr_code?: string
    } | null>(null)
  const billingLabel: Record<string, string> = {
    redeem: 'Redeem',
    subscribe: 'Subscribe',
    recharge: 'Recharge',
  }
  const [plan, setPlan] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<SiteKey | null>(null)
  const [unlimited, setUnlimited] = useState(false)
  const call = <T,>(op: string, body?: object) =>
    upstreamAction<T>(site.id, op, { origin: site.origin, ...body })
  const owner = useAuthStore((state) => state.auth.user?.id)
  const queryKey = ['upstream-site', owner, site.id, site.kind, site.origin]
  const publicNews = tab === 'announcements' && site.kind === 'newapi'
  const connection = useSiteConnection(site, enabled && !publicNews)
  const connected = enabled && connection.data?.connected === true
  const savedUnverified = enabled && connection.data?.connected === null
  const needsLogin =
    enabled && !publicNews && connection.data?.connected === false
  const news = useQuery({
    queryKey: [...queryKey, 'announcements'],
    staleTime: 30000,
    enabled: enabled && tab === 'announcements' && (publicNews || connected),
    retry: false,
    queryFn: () =>
      call<{ Title: string; Content: string; SourceKey: string }[]>(
        'announcements'
      ),
  })
  const keys = useQuery({
    queryKey: [...queryKey, 'keys', page, search, statusFilter],
    enabled: connected && tab === 'keys',
    retry: false,
    queryFn: () =>
      call<KeyPage>('keys', { page, search, status_filter: statusFilter }),
  })
  const groups = useQuery({
    queryKey: [...queryKey, 'groups', tab, connected],
    enabled:
      (connected && tab === 'keys') ||
      (enabled &&
        tab === 'groups' &&
        !connection.isPending &&
        (site.id > 0 || connected)),
    retry: false,
    queryFn: async () => {
      type Group = { id: number; name: string; ratio?: number }
      if (site.id < 0) {
        return { rows: await call<Group[]>('groups'), publicRates: false }
      }
      if (connected && (tab === 'keys' || site.kind !== 'newapi')) {
        try {
          const rows = await call<Group[]>('groups')
          if (Array.isArray(rows) && (rows.length || tab === 'keys')) {
            return { rows, publicRates: false }
          }
        } catch (error) {
          if (tab === 'keys') throw error
        }
      }
      const response = await api.get(`${monitorPath}/${site.id}/groups`, {
        skipErrorHandler: true,
      })
      const data = requireServerSuccess(response.data).data
      if (!Array.isArray(data)) throw new Error('Invalid group response')
      return { rows: data as Group[], publicRates: site.kind === 'newapi' }
    },
  })
  const groupRates = new Map(
    site.kind === 'newapi'
      ? groups.data?.rows.map((group) => [group.name, group.ratio] as const)
      : []
  )
  const methods = useQuery({
    queryKey: [...queryKey, 'methods'],
    enabled: connected && tab === 'billing' && billing === 'recharge',
    retry: false,
    queryFn: () => call<Methods>('methods'),
  })
  const plans = useQuery({
    queryKey: [...queryKey, 'plans'],
    enabled: connected && tab === 'billing' && billing === 'subscribe',
    retry: false,
    queryFn: () => call<Plans>('plans'),
  })
  const usage = useQuery({
    queryKey: [...queryKey, 'usage'],
    enabled: connected && tab === 'billing' && billing === 'subscribe',
    retry: false,
    queryFn: () =>
      call<
        {
          id: number
          group_name: string
          status: string
          expires_at?: string
        }[]
      >('usage'),
  })
  const mutation = useMutation({
    mutationFn: (op: Operation) =>
      call<{ pay_url?: string; qr_code?: string } | null>(op.name, op.body),
    onSuccess: (result, op) => {
      setPending(null)
      setEditing(null)
      setPayment(
        op.name === 'subscribe' || op.name === 'recharge' ? result : null
      )
      void cache.invalidateQueries({ queryKey })
      toast.success(t('Success'))
      if (op.name === 'create-key') setCreateOpen(false)
    },
    onError: (error) => toast.error(getServerErrorMessage(error)),
  })
  function submit(e: FormEvent<HTMLFormElement>, name: string, label: string) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const body: Record<string, unknown> = { confirmed: true }
    for (const [key, val] of form.entries()) body[key] = val
    if (form.has('amount')) body.amount = Number(field(form, 'amount'))
    if (form.has('group_id')) {
      const value = Number(field(form, 'group_id'))
      if (value > 0) body.group_id = value
      else delete body.group_id
    }
    if (name === 'create-key') {
      mutation.mutate({ name, label, body })
      return
    }
    setPending({ name, label, body })
  }
  const err = [connection, news, keys, groups, methods, plans, usage].find(
    (q) => q.isEnabled && q.isError && (q !== connection || tab !== 'groups')
  )
  const chosenPlan =
    plans.data?.plans?.find((p) => p.id === plan) ?? plans.data?.plans?.[0]
  const paymentMethods =
    billing === 'subscribe'
      ? plans.data?.methods?.filter(
          (m) =>
            !chosenPlan?.payment_methods?.length ||
            chosenPlan.payment_methods.includes(m.type)
        )
      : methods.data?.methods
  return (
    <div className='space-y-3'>
      {err && (
        <p role='alert' className='text-destructive text-sm'>
          {getServerErrorMessage(err.error)}
        </p>
      )}
      {enabled && !publicNews && connection.isPending && (
        <p role='status'>{t('Loading...')}</p>
      )}
      {savedUnverified && connection.data?.check_error_key && !publicNews && (
        <p role='alert' className='text-destructive text-sm'>
          {t(connection.data.check_error_key)}
        </p>
      )}
      {(connection.isError || savedUnverified) &&
        !publicNews &&
        tab !== 'groups' && (
          <Button
            size='sm'
            variant='outline'
            onClick={() => void connection.refetch()}
          >
            {t('Retry')}
          </Button>
        )}
      {needsLogin &&
        tab !== 'channels' &&
        (tab !== 'groups' ||
          groups.isError ||
          (groups.isSuccess && !groups.data.rows.length)) && (
          <div className='bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm'>
            {t('Sign in required')}
            <Button size='sm' variant='outline' onClick={onConfigure}>
              {t('Credentials')}
            </Button>
          </div>
        )}
      {tab === 'announcements' && (publicNews || connected) && (
        <>
          <div className='flex flex-wrap justify-end gap-2'>
            <Button
              size='sm'
              variant='outline'
              disabled={news.isFetching}
              onClick={() => void news.refetch()}
            >
              {t('Refresh')}
            </Button>
            <Button
              variant='info'
              size='sm'
              disabled={mutation.isPending}
              onClick={() =>
                mutation.mutate({
                  name: 'sync-announcements',
                  label: 'Sync',
                  body: {},
                })
              }
            >
              {t('Sync')}
            </Button>
          </div>
          {news.data?.map((n) => (
            <Card key={n.SourceKey} className='gap-2 p-4'>
              <h3>{n.Title}</h3>
              <p className='break-words whitespace-pre-wrap'>{n.Content}</p>
            </Card>
          ))}
          {news.isSuccess && !news.data?.length && (
            <p>{t('No announcements')}</p>
          )}
        </>
      )}
      {tab === 'groups' && enabled && (
        <div className='space-y-2'>
          {groups.isError ? (
            <Button
              size='sm'
              variant='outline'
              onClick={() => void groups.refetch()}
            >
              {t('Retry')}
            </Button>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('Group')}</TableHead>
                  <TableHead className='text-end'>
                    {groups.data?.publicRates && <>{t('Public')} · </>}
                    {t('Group ratio')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groups.data?.rows.map((group) => (
                  <TableRow
                    key={site.kind === 'newapi' ? group.name : group.id}
                  >
                    <TableCell className='break-all whitespace-normal'>
                      {group.name}
                    </TableCell>
                    <TableCell className='text-end tabular-nums'>
                      {formatRate(group.ratio)}
                    </TableCell>
                  </TableRow>
                ))}
                {!groups.data?.rows.length && (
                  <TableRow>
                    <TableCell
                      colSpan={2}
                      className='text-muted-foreground text-center'
                    >
                      {groups.isPending ? t('Loading...') : t('No data')}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </div>
      )}
      {tab === 'keys' && connected && (
        <>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <Input
              className='sm:w-56'
              placeholder={t('Search')}
              value={search}
              onChange={(e) => {
                setPage(1)
                setSearch(e.target.value)
              }}
            />
            <div className='flex flex-wrap gap-2'>
              <NativeSelect
                aria-label={t('Status')}
                value={statusFilter}
                onChange={(e) => {
                  setPage(1)
                  setStatusFilter(e.target.value)
                }}
              >
                <option value=''>{t('All statuses')}</option>
                <option value='active'>{t('Enabled')}</option>
                <option value='disabled'>{t('Disabled')}</option>
              </NativeSelect>
              <Button
                variant='outline'
                disabled={!connected || keys.isFetching}
                onClick={() => void keys.refetch()}
              >
                {t('Refresh')}
              </Button>
              <Button disabled={!connected} onClick={() => setCreateOpen(true)}>
                {t('Create API key')}
              </Button>
            </div>
            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('Create API key')}</DialogTitle>
                </DialogHeader>
                <form
                  className='grid gap-3'
                  onSubmit={(e) => submit(e, 'create-key', 'Create API key')}
                >
                  <Input
                    className='sm:w-48'
                    name='name'
                    placeholder={t('Name')}
                    required
                  />
                  <NativeSelect
                    aria-label={t('Group')}
                    name={site.kind === 'newapi' ? 'group' : 'group_id'}
                  >
                    <option value=''>{t('Default')}</option>
                    {groups.data?.rows.map((g) => (
                      <option
                        key={g.name}
                        value={site.kind === 'newapi' ? g.name : g.id}
                      >
                        {g.name}
                        {g.ratio != null && ` · ×${g.ratio}`}
                      </option>
                    ))}
                  </NativeSelect>
                  <Button type='submit' disabled={mutation.isPending}>
                    {t('Create API key')}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>
          <Table className='max-md:block'>
            <TableHeader className='max-md:hidden'>
              <TableRow>
                {[
                  'Name',
                  'Group',
                  'Group ratio',
                  'Quota',
                  'Limits',
                  'Status',
                  'Actions',
                ].map((l) => (
                  <TableHead key={l}>{t(l)}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody className='max-md:block'>
              {!keys.data?.items?.length && (
                <TableRow>
                  <TableCell
                    className='text-muted-foreground py-6 text-center'
                    colSpan={7}
                  >
                    {keys.isError && t('Failed to load')}
                    {!keys.isError &&
                      (keys.isFetching ? t('Loading...') : t('No data'))}
                  </TableCell>
                </TableRow>
              )}
              {keys.data?.items?.map((k) => (
                <TableRow
                  key={k.id}
                  className='max-md:grid max-md:gap-2 max-md:p-3 max-md:[&>td]:p-0'
                >
                  <TableCell className='whitespace-normal'>
                    <strong>{k.name || `#${k.id}`}</strong>
                    {k.key_masked && (
                      <div className='text-muted-foreground font-mono text-xs'>
                        {k.key_masked}
                      </div>
                    )}
                    <div className='text-muted-foreground text-xs'>
                      {t('Expires')} ·{' '}
                      {k.expires_at
                        ? new Date(k.expires_at).toLocaleString(
                            toIntlLocale(i18n.language)
                          )
                        : t('Never')}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className='text-muted-foreground me-2 md:hidden'>
                      {t('Group')}
                    </span>
                    {k.group_name || '—'}
                  </TableCell>
                  <TableCell className='tabular-nums'>
                    <span className='text-muted-foreground me-2 md:hidden'>
                      {t('Group ratio')}
                    </span>
                    {formatRate(
                      k.group_ratio ?? groupRates.get(k.group_name ?? '')
                    )}
                  </TableCell>
                  <TableCell>
                    <span className='text-muted-foreground me-2 md:hidden'>
                      {t('Quota')}
                    </span>
                    {k.quota_used} /{' '}
                    {k.unlimited_quota ||
                    (site.kind === 'sub2api' && k.quota === 0)
                      ? t('Unlimited')
                      : k.quota}
                    {k.remain_quota != null && !k.unlimited_quota && (
                      <div className='text-muted-foreground text-xs'>
                        {t('Remaining quota')} · {k.remain_quota}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className='text-xs whitespace-normal'>
                    {site.kind === 'sub2api' && (
                      <div>
                        5h {k.rate_limit_5h} · 1d {k.rate_limit_1d} · 7d{' '}
                        {k.rate_limit_7d}
                      </div>
                    )}
                    {!!k.ip_whitelist?.length && (
                      <div>
                        {t('IP whitelist')} · {k.ip_whitelist.join(', ')}
                      </div>
                    )}
                    {!!k.ip_blacklist?.length && (
                      <div>
                        {t('IP blacklist')} · {k.ip_blacklist.join(', ')}
                      </div>
                    )}
                    {site.kind === 'newapi' &&
                      !k.ip_whitelist?.length &&
                      !k.ip_blacklist?.length &&
                      '—'}
                  </TableCell>
                  <TableCell>
                    {t(
                      {
                        active: 'Enabled',
                        disabled: 'Disabled',
                        expired: 'Expired',
                        quota_exhausted: 'Exhausted',
                      }[k.status] ?? 'Unknown'
                    )}
                  </TableCell>
                  <TableCell>
                    <div className='flex flex-wrap gap-1'>
                      <Button
                        size='sm'
                        variant='outline'
                        onClick={async () => {
                          try {
                            const value = await call<string>('key-value', {
                              id: k.id,
                              confirmed: true,
                            })
                            if (!value || !(await copyToClipboard(value))) {
                              throw new Error()
                            }
                            toast.success(t('Copied'))
                          } catch {
                            toast.error(
                              t(
                                'Upstream operation failed. Check the account and permissions.'
                              )
                            )
                          }
                        }}
                      >
                        {t('Copy API key')}
                      </Button>
                      <Button
                        size='sm'
                        variant='outline'
                        onClick={() => {
                          setUnlimited(
                            !!k.unlimited_quota ||
                              (site.kind === 'sub2api' && k.quota === 0)
                          )
                          setEditing(k)
                        }}
                      >
                        {t('Edit')}
                      </Button>
                      <Button
                        tone={k.status === 'active' ? 'warning' : 'success'}
                        size='sm'
                        variant='outline'
                        onClick={() =>
                          setPending({
                            name: 'update-key',
                            label: k.status === 'active' ? 'Disable' : 'Enable',
                            body: {
                              confirmed: true,
                              id: k.id,
                              status:
                                k.status === 'active' ? 'disabled' : 'active',
                            },
                          })
                        }
                      >
                        {t(k.status === 'active' ? 'Disable' : 'Enable')}
                      </Button>
                      <Button
                        tone='danger'
                        size='sm'
                        variant='ghost'
                        onClick={() =>
                          setPending({
                            name: 'delete-key',
                            label: 'Delete',
                            body: { confirmed: true, id: k.id },
                          })
                        }
                      >
                        {t('Delete')}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className='flex justify-end gap-2'>
            <Button
              size='sm'
              variant='ghost'
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              {t('Previous')}
            </Button>
            <Button
              size='sm'
              variant='ghost'
              disabled={page * 20 >= (keys.data?.total ?? 0)}
              onClick={() => setPage(page + 1)}
            >
              {t('Next')}
            </Button>
          </div>
        </>
      )}
      {tab === 'billing' && (
        <Card className='gap-4 p-4'>
          <div className='flex flex-wrap gap-1'>
            {site.kind === 'newapi' && site.origin?.startsWith('https://') && (
              <a
                className={buttonVariants({ size: 'sm', variant: 'outline' })}
                href={new URL('/console/topup', site.origin).href}
                target='_blank'
                rel='noopener noreferrer'
              >
                {t('Recharge')} <ExternalLink aria-hidden='true' />
              </a>
            )}
            {(site.kind === 'newapi'
              ? [['redeem', 'Redeem']]
              : [
                  ['recharge', 'Recharge'],
                  ['redeem', 'Redeem'],
                  ['subscribe', 'Subscriptions'],
                ]
            ).map(([v, l]) => (
              <Button
                size='sm'
                key={v}
                variant={billing === v ? 'secondary' : 'ghost'}
                onClick={() => {
                  setBilling(v)
                  setPayment(null)
                }}
              >
                {t(l)}
              </Button>
            ))}
          </div>
          <form
            key={billing}
            onSubmit={(e) => submit(e, billing, billingLabel[billing])}
            className='grid gap-3 sm:grid-cols-3 sm:items-end'
          >
            {billing === 'redeem' ? (
              <label>
                {t('Redemption code')}
                <Input name='code' required />
              </label>
            ) : (
              <>
                {billing === 'recharge' ? (
                  <label>
                    {t('Amount')}
                    <Input
                      name='amount'
                      type='number'
                      step='.01'
                      min='.01'
                      required
                    />
                  </label>
                ) : (
                  <label>
                    {t('Plan')}
                    <NativeSelect
                      name='plan'
                      value={chosenPlan?.id ?? ''}
                      onChange={(e) => setPlan(e.target.value)}
                      required
                    >
                      {plans.data?.plans?.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · {p.price} {p.currency}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                )}
                <label>
                  {t('Payment method')}
                  <NativeSelect required name='method'>
                    {paymentMethods?.map((m) => (
                      <option key={m.type} value={m.type}>
                        {m.name}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              </>
            )}
            <Button
              type='submit'
              disabled={
                !connected ||
                mutation.isPending ||
                (billing !== 'redeem' && !paymentMethods?.length)
              }
            >
              {t(billingLabel[billing])}
            </Button>
          </form>
          {billing === 'subscribe' &&
            usage.data?.map((item) => (
              <div key={item.id} className='rounded-lg border p-3 text-sm'>
                <strong>{item.group_name}</strong>
                <p>
                  {item.status} ·{' '}
                  {item.expires_at
                    ? new Date(item.expires_at).toLocaleDateString()
                    : '—'}
                </p>
              </div>
            ))}
          {payment?.pay_url && /^https:\/\//i.test(payment.pay_url) && (
            <Button
              render={
                <a
                  href={payment.pay_url}
                  target='_blank'
                  rel='noopener noreferrer'
                />
              }
            >
              {t('Pay now')}
            </Button>
          )}
          {payment?.qr_code && (
            <p className='text-sm break-all'>{payment.qr_code}</p>
          )}
        </Card>
      )}
      <Dialog
        open={!!editing}
        onOpenChange={(v) => {
          if (!v && !mutation.isPending) setEditing(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('Edit')} · {editing?.name}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <form
              className='grid gap-3'
              onSubmit={(e) => {
                e.preventDefault()
                const quota = unlimited
                  ? undefined
                  : Number(new FormData(e.currentTarget).get('quota'))
                mutation.mutate({
                  name: 'key-quota',
                  label: 'Quota',
                  body: { id: editing.id, unlimited, quota, confirmed: true },
                })
              }}
            >
              <label className='flex items-center gap-2'>
                <input
                  type='checkbox'
                  checked={unlimited}
                  onChange={(e) => setUnlimited(e.target.checked)}
                />
                {t('Unlimited')}
              </label>
              {!unlimited && (
                <label>
                  {site.kind === 'newapi' ? t('Remaining quota') : t('Quota')}{' '}
                  (USD)
                  <Input
                    type='number'
                    name='quota'
                    required
                    min={site.kind === 'newapi' ? 0 : 0.01}
                    max={1000000}
                    step='0.01'
                    defaultValue={
                      editing.remain_quota != null && site.kind === 'newapi'
                        ? editing.remain_quota
                        : editing.quota
                    }
                  />
                </label>
              )}
              <Button
                type='submit'
                disabled={mutation.isPending}
              >
                {t('Save')}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!pending}
        onOpenChange={(v) => {
          if (!v && !mutation.isPending) setPending(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t(pending?.label ?? 'Confirm')} · {site.name}
            </DialogTitle>
          </DialogHeader>
          {pending?.body.amount != null && (
            <p>
              {t('Amount')} · {String(pending.body.amount)}
            </p>
          )}
          {pending?.body.id != null && <p>ID · {String(pending.body.id)}</p>}
          {pending?.body.plan != null && (
            <p>
              {chosenPlan?.name} · {chosenPlan?.price} {chosenPlan?.currency}
            </p>
          )}
          <Button
            variant={
              pending?.name === 'delete-key'
                ? 'destructive'
                : pending?.body.status === 'disabled'
                  ? 'warning'
                  : 'success'
            }
            disabled={mutation.isPending}
            onClick={() => pending && mutation.mutate(pending)}
          >
            {t('Confirm')}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}
