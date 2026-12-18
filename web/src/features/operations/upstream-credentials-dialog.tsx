import { useQueryClient } from '@tanstack/react-query'
import { LoaderCircle, LogIn, Unplug } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import {
  asSiteAccount,
  sitesPath,
  upstreamAction,
  type UpstreamAccount,
} from './upstream-data'
import { useSiteConnection } from './use-site-connection'

export function UpstreamCredentialsDialog({
  site,
  enabled,
  onClose,
  onConnected,
}: {
  site: UpstreamAccount
  enabled: boolean
  onClose: () => void
  onConnected: (site: UpstreamAccount, loggedIn: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const cache = useQueryClient()
  const owner = useAuthStore((s) => s.auth.user?.id)
  const creating = site.id === 0
  const [kind, setKind] = useState(site.kind)
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [turnstile, setTurnstile] = useState(
    site.preferences?.turnstile ?? false
  )
  const [sync, setSync] = useState(site.preferences?.sync_announcements ?? true)
  const [tags, setTags] = useState(site.preferences?.tags ?? '')
  const [notes, setNotes] = useState(site.preferences?.notes ?? '')
  const connection = useSiteConnection(site, enabled && !creating)
  const saved =
    !!connection.data?.last_login_at || connection.data?.connected === true
  const [method, setMethod] = useState('password')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [disconnect, setDisconnect] = useState(false)
  const newAPI = kind === 'newapi'
  let statusError = ''
  if (connection.isError) {
    statusError = getServerErrorMessage(connection.error)
  } else if (connection.data?.check_error_key) {
    statusError = t(connection.data.check_error_key)
  }

  async function perform(
    action: 'connect' | 'disconnect' | 'save',
    data: object = {}
  ) {
    if (busy || !enabled) return
    setBusy(action)
    setError('')
    const preferences = {
      turnstile,
      sync_announcements: sync,
      tags: tags.trim(),
      notes: notes.trim(),
    }
    const refreshPreferences = () =>
      cache.invalidateQueries({
        queryKey: ['upstream-site-preferences', owner],
      })
    try {
      if (creating) {
        const raw = address.trim()
        const input = raw.includes('://') ? raw : 'https://' + raw
        const url = URL.canParse(input) ? new URL(input) : null
        if (
          !url ||
          url.protocol !== 'https:' ||
          url.username ||
          url.password ||
          url.pathname !== '/' ||
          url.search ||
          url.hash
        ) {
          setError(t('Enter an HTTPS site URL without a path.'))
          return
        }
        const response = await api.post(
          sitesPath,
          { name: name.trim(), kind, origin: url.origin, preferences, ...data },
          { skipErrorHandler: true }
        )
        const created = asSiteAccount(requireServerSuccess(response.data).data)
        await Promise.all([
          refreshPreferences(),
          cache.invalidateQueries({ queryKey: ['upstream-sites', owner] }),
        ])
        onConnected(created, action === 'connect')
        return
      }
      if (action === 'save') {
        await upstreamAction(site.id, 'preferences', {
          origin: site.origin,
          preferences,
        })
        await refreshPreferences()
        toast.success(t('Success'))
        onClose()
        return
      }
      await upstreamAction(site.id, action, {
        origin: site.origin,
        ...(action === 'connect' ? { preferences } : {}),
        ...data,
      })
      if (action === 'connect') await refreshPreferences()
      const queryKey = ['upstream-site', owner, site.id, site.kind, site.origin]
      await cache.cancelQueries({ queryKey })

      cache.removeQueries({
        queryKey,
        predicate: (q) => q.queryKey.at(-1) !== 'connection',
      })
      cache.setQueryData([...queryKey, 'connection'], {
        connected: action === 'connect',
      })
      if (action === 'connect') {
        void cache.invalidateQueries({
          queryKey: [...queryKey, 'connection'],
          refetchType: 'none',
        })
      }
      void cache.invalidateQueries({
        queryKey: ['upstream-key-rate', owner, site.id],
      })
      toast.success(t('Success'))
      if (action === 'connect') onConnected(site, true)
      if (action === 'disconnect') onClose()
    } catch (err) {
      if (/turnstile/i.test(getServerErrorMessage(err)) && action === 'connect')
        setTurnstile(true)
      if (creating || action === 'save') {
        setError(getServerErrorMessage(err))
        return
      }
      let stage = t('Disconnect')
      if (action === 'connect') {
        stage =
          method === 'password' ? 'POST /api/v1/auth/login' : t('Access token')
        if (newAPI)
          stage =
            method === 'password'
              ? 'POST /api/user/login'
              : 'GET /api/user/self'
      }
      setError(`${site.origin} · ${stage} · ${getServerErrorMessage(err)}`)
    } finally {
      setDisconnect(false)
      setBusy('')
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (method === 'token') {
      void perform('connect', {
        token: String(form.get('token')).trim(),
        user_id: Number(form.get('user_id')),
      })
    } else {
      void perform('connect', {
        username: String(form.get('username')).trim(),
        password: form.get('password'),
        challenge: String(form.get('challenge') ?? '').trim(),
      })
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent
        className='flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl'
        showCloseButton={!busy}
      >
        <DialogHeader className='shrink-0 border-b px-5 py-4 pe-12'>
          <DialogTitle>
            {creating
              ? t('Add upstream')
              : saved
                ? `${t('Edit')} · ${t('Credentials')}`
                : t('Connect upstream account')}
          </DialogTitle>
        </DialogHeader>
        <form className='flex min-h-0 flex-col' onSubmit={submit}>
          <fieldset
            disabled={!!busy || !enabled}
            className='grid min-w-0 gap-4 overflow-y-auto p-5 sm:grid-cols-2 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-1.5'
          >
            <label>
              {t('Platform')}
              {creating ? (
                <NativeSelect
                  className='w-full'
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value)
                    setError('')
                  }}
                >
                  <option value='sub2api'>Sub2API</option>
                  <option value='newapi'>New API</option>
                </NativeSelect>
              ) : (
                <Input
                  readOnly
                  value={newAPI ? 'New API' : 'Sub2API'}
                  className='bg-muted/50'
                />
              )}
            </label>
            <label>
              {site.id > 0 ? t('Upstream channel') : t('Name')}
              {creating ? (
                <Input
                  maxLength={128}
                  value={name}
                  placeholder={t('Optional')}
                  onChange={(e) => setName(e.target.value)}
                />
              ) : (
                <Input
                  readOnly
                  className='bg-muted/50'
                  value={
                    site.id > 0 ? '#' + site.id + ' ' + site.name : site.name
                  }
                />
              )}
            </label>
            <label className='sm:col-span-2'>
              {t('Site URL')}
              <Input
                readOnly={!creating}
                value={creating ? address : (site.origin ?? '')}
                onChange={(e) => setAddress(e.target.value)}
                placeholder='https://example.com'
                maxLength={280}
                required
                className={creating ? '' : 'bg-muted/50'}
              />
            </label>
            {saved && (
              <div className='flex flex-wrap items-center gap-2 border-y py-3 sm:col-span-2'>
                <div className='me-auto text-xs'>
                  <p>
                    {connection.data?.connected
                      ? t('Signed in')
                      : t('Configured')}{' '}
                    {connection.data?.user_id
                      ? ` · UID #${connection.data.user_id}`
                      : ''}
                  </p>
                  {!!connection.data?.last_login_at && (
                    <p className='text-muted-foreground mt-1'>
                      {t('Last Login')} ·{' '}
                      {new Date(
                        connection.data.last_login_at * 1000
                      ).toLocaleString(toIntlLocale(i18n.language))}
                    </p>
                  )}
                </div>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  onClick={() => setDisconnect(true)}
                >
                  <Unplug />
                  {t('Disconnect')}
                </Button>
              </div>
            )}
            <label className='sm:col-span-2'>
              {t('Login method')}
              <NativeSelect
                className='w-full'
                value={method}
                onChange={(e) => {
                  setMethod(e.target.value)
                  setError('')
                }}
              >
                <option value='password'>{t('Password')}</option>
                <option value='token'>{t('Access token')}</option>
              </NativeSelect>
            </label>
            {method === 'password' ? (
              <>
                <label>
                  {newAPI ? t('Username') : t('Email')}
                  <Input
                    name='username'
                    type={newAPI ? 'text' : 'email'}
                    autoComplete='off'
                    required
                    maxLength={256}
                  />
                </label>
                <label>
                  {t('Password')}
                  <Input
                    name='password'
                    type='password'
                    autoComplete='new-password'
                    required
                    maxLength={2048}
                  />
                </label>
              </>
            ) : (
              <>
                {newAPI && (
                  <label>
                    {t('User ID')}
                    <Input
                      name='user_id'
                      type='number'
                      min='1'
                      required
                      defaultValue={connection.data?.user_id || ''}
                    />
                  </label>
                )}
                <label className={newAPI ? '' : 'sm:col-span-2'}>
                  {t('Access token')}
                  <Input
                    name='token'
                    type='password'
                    required
                    maxLength={8192}
                    autoComplete='off'
                  />
                </label>
              </>
            )}
            <div className='grid min-w-0 gap-3 rounded-lg border p-3 sm:col-span-2'>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <div className='flex items-center gap-2'>
                  <Switch
                    id='site-turnstile'
                    checked={turnstile}
                    onCheckedChange={setTurnstile}
                    disabled={method !== 'password'}
                  />
                  <label htmlFor='site-turnstile'>
                    {t('Turnstile required at login')}
                  </label>
                </div>
                <div className='flex items-center gap-2'>
                  <Switch
                    id='site-sync'
                    checked={sync}
                    onCheckedChange={setSync}
                  />
                  <label htmlFor='site-sync'>
                    {t('Auto-sync announcements')}
                  </label>
                </div>
              </div>
              {turnstile && method === 'password' && (
                <label>
                  {t('Turnstile token')}
                  <Input
                    name='challenge'
                    type='password'
                    autoComplete='off'
                    maxLength={8192}
                    required
                  />
                </label>
              )}
              <p className='text-muted-foreground text-xs leading-5'>
                {t(
                  'Sessions are encrypted. Passwords and Turnstile tokens are used only for this login.'
                )}
              </p>
            </div>
            <label>
              {t('Tags (comma-separated)')}
              <Input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                maxLength={256}
                placeholder={t('Primary, backup')}
              />
            </label>
            <label>
              {t('Notes')}
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1024}
              />
            </label>
            {(error || statusError) && (
              <p
                role='alert'
                className='text-destructive text-sm wrap-anywhere sm:col-span-2'
              >
                {error || statusError}
              </p>
            )}
          </fieldset>
          <DialogFooter className='m-0 shrink-0 flex-row flex-wrap justify-end px-5 py-3'>
            <Button
              type='button'
              variant='outline'
              disabled={!!busy}
              onClick={onClose}
            >
              {t('Cancel')}
            </Button>
            <Button
              tone='info'
              type='button'
              variant='outline'
              disabled={!!busy || !enabled || (creating && !address.trim())}
              onClick={() => void perform('save')}
            >
              {creating ? t('Save site only') : t('Save settings')}
            </Button>
            <Button
              type='submit'
              disabled={
                !!busy ||
                !enabled ||
                (creating
                  ? !address.trim()
                  : !site.origin || connection.isPending)
              }
            >
              {busy ? <LoaderCircle className='animate-spin' /> : <LogIn />}
              {t('Save and log in')}
            </Button>
          </DialogFooter>
        </form>
        <Dialog
          open={disconnect}
          onOpenChange={(open) => {
            if (!busy) setDisconnect(open)
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {t('Disconnect')} · {site.name}
              </DialogTitle>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant='outline'
                disabled={!!busy}
                onClick={() => setDisconnect(false)}
              >
                {t('Cancel')}
              </Button>
              <Button
                variant='destructive'
                disabled={!!busy}
                onClick={() => void perform('disconnect')}
              >
                {t('Confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  )
}
