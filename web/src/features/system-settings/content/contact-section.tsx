import { Save } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  CONTACT_LABELS,
  contactHref,
  getContactDraft,
  type ContactKind,
  type ContactMethod,
} from '@/features/dashboard/lib/contact-methods'
import { api } from '@/lib/api'
import { resolveSiteAssetUrl } from '@/lib/site-assets'

import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

function contactError(method: ContactMethod): string {
  if (!method.enabled) return ''
  if (method.kind === 'email' && !contactHref(method)) {
    return 'Enter a valid email address.'
  }
  if (!method.kind.startsWith('telegram_')) return ''
  if (method.address.trim()) {
    return contactHref(method) ? '' : 'Enter a valid Telegram address.'
  }
  return !method.image.trim()
    ? 'Enter a Telegram address or upload a QR code.'
    : ''
}

type MethodCardProps = {
  method: ContactMethod
  locked: boolean
  uploading: boolean
  pending: boolean
  error?: string
  change: (patch: Partial<ContactMethod>) => void
  upload: (event: ChangeEvent<HTMLInputElement>) => void
}

function MethodCard(props: MethodCardProps) {
  const { t } = useTranslation()
  const file = useRef<HTMLInputElement>(null)
  const method = props.method
  const title = t(CONTACT_LABELS[method.kind])
  const telegram = method.kind.startsWith('telegram_')
  const legacy = method.kind.startsWith('legacy_')
  const label = telegram ? t('Telegram address') : t('Email')

  return (
    <fieldset
      aria-label={title}
      disabled={props.pending}
      className='min-w-0 space-y-3 rounded-md border p-4'
    >
      <div className='flex items-center justify-between gap-3'>
        <span className='text-sm font-semibold'>{title}</span>
        <Switch
          aria-label={title}
          checked={method.enabled}
          disabled={props.pending || props.locked}
          onCheckedChange={(enabled) => props.change({ enabled })}
        />
      </div>
      {(telegram || method.kind === 'email') && (
        <label className='grid gap-1.5 text-xs'>
          {label}
          <Input
            aria-invalid={Boolean(props.error)}
            type={telegram ? 'text' : 'email'}
            placeholder={
              telegram ? '@username / t.me/…' : 'support@example.com'
            }
            value={method.address}
            onChange={(event) => props.change({ address: event.target.value })}
          />
        </label>
      )}
      {(telegram || legacy) && (
        <div className='space-y-2'>
          <label className='grid gap-1.5 text-xs'>
            {t('Image URL')}
            <Input
              value={method.image}
              disabled={props.uploading}
              onChange={(event) => props.change({ image: event.target.value })}
            />
          </label>
          <input
            ref={file}
            aria-label={t('Upload QR code')}
            accept='image/png,image/jpeg,image/webp,image/svg+xml'
            type='file'
            hidden
            disabled={props.uploading}
            onChange={props.upload}
          />
          <div className='flex flex-wrap items-start gap-3'>
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={props.uploading}
              onClick={() => file.current?.click()}
            >
              {t('Upload QR code')}
            </Button>
            {method.image.trim() &&
              URL.canParse(method.image, window.location.origin) && (
                <img
                  className='size-24 rounded-sm border bg-white object-contain p-1'
                  alt={t('QR code')}
                  src={resolveSiteAssetUrl(method.image)}
                />
              )}
          </div>
        </div>
      )}
      {method.kind === 'ticket' && (
        <p className='text-muted-foreground text-xs'>
          {t('Opens the support ticket page.')}
        </p>
      )}
      {legacy && (
        <div className='grid gap-2'>
          <Input
            aria-label={t('Chinese title')}
            placeholder={t('Chinese title')}
            value={method.title_zh}
            onChange={(e) => props.change({ title_zh: e.target.value })}
          />
          <Textarea
            aria-label={t('Chinese description')}
            placeholder={t('Chinese description')}
            value={method.caption_zh}
            onChange={(e) => props.change({ caption_zh: e.target.value })}
          />
          <Input
            aria-label={t('English title')}
            placeholder={t('English title')}
            value={method.title}
            onChange={(e) => props.change({ title: e.target.value })}
          />
          <Textarea
            aria-label={t('English description')}
            placeholder={t('English description')}
            value={method.caption}
            onChange={(e) => props.change({ caption: e.target.value })}
          />
        </div>
      )}
      {props.error && (
        <p role='alert' className='text-destructive text-xs'>
          {t(props.error)}
        </p>
      )}
    </fieldset>
  )
}

function ContactForm(props: { initial: ContactMethod[] }) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const [draft, setDraft] = useState(props.initial)
  const [uploads, setUploads] = useState<Partial<Record<ContactKind, boolean>>>(
    {}
  )
  const [submitted, setSubmitted] = useState(false)
  const enabledCount = draft.filter((method) => method.enabled).length
  const busy = Object.values(uploads).some(Boolean) || updateOption.isPending

  function change(kind: ContactKind, patch: Partial<ContactMethod>) {
    setDraft((rows) =>
      rows.map((row) => (row.kind === kind ? { ...row, ...patch } : row))
    )
  }

  async function upload(
    event: ChangeEvent<HTMLInputElement>,
    kind: ContactKind
  ) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error(t('Please select an image file'))
      return
    }
    setUploads((prev) => ({ ...prev, [kind]: true }))
    try {
      const data = new FormData()
      data.append('file', file)
      const res = await api.post('/api/site/contact/upload', data, {
        skipErrorHandler: true,
      })
      const url = res.data?.data?.url
      if (!res.data?.success || typeof url !== 'string' || !url) {
        toast.error(res.data?.message || t('Upload failed'))
        return
      }
      change(kind, { image: url })
      toast.success(t('Image uploaded successfully'))
    } catch {
      toast.error(t('Upload failed'))
    } finally {
      setUploads((prev) => ({ ...prev, [kind]: false }))
    }
  }

  function save() {
    setSubmitted(true)
    if (busy || enabledCount > 2 || draft.some(contactError)) return
    updateOption.mutate({
      key: 'console_setting.contact_methods',
      value: JSON.stringify(draft),
    })
  }

  return (
    <SettingsSection title={t('Contact Panel')}>
      <p className='text-muted-foreground text-sm'>
        {t('Enable up to two contact methods.')}{' '}
        <span aria-live='polite'>({enabledCount}/2)</span>
      </p>
      <div className='grid items-start gap-3 lg:grid-cols-2'>
        {draft.map((method) => (
          <MethodCard
            key={method.kind}
            method={method}
            pending={updateOption.isPending}
            locked={!method.enabled && enabledCount >= 2}
            uploading={Boolean(uploads[method.kind])}
            error={submitted ? contactError(method) : ''}
            change={(patch) => change(method.kind, patch)}
            upload={(event) => void upload(event, method.kind)}
          />
        ))}
      </div>
      <Button
        size='sm'
        className='w-fit'
        onClick={save}
        disabled={busy}
      >
        <Save className='size-4' />
        {updateOption.isPending ? t('Saving...') : t('Save Settings')}
      </Button>
    </SettingsSection>
  )
}

export function ContactSection(props: { values: Record<string, unknown> }) {
  return (
    <ContactForm
      key={JSON.stringify(props.values)}
      initial={getContactDraft(props.values)}
    />
  )
}
