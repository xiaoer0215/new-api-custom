/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Download, Eye, RotateCcw, Send, Save, Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { handleServerError } from '@/lib/handle-server-error'

import {
  getEmailTemplates,
  previewEmailTemplate,
  testEmailTemplate,
  updateEmailTemplates,
  type EmailTemplate,
  type EmailTemplateDraft,
  type EmailTemplateLanguage,
  type EmailTemplateSnapshot,
} from './email-template-api'
import { EmailTemplateCopy } from './email-template-copy'
import {
  EMAIL_TEMPLATE_BUNDLE_PREFIX,
  EMAIL_TEMPLATE_IMPORT_PREFIX,
  MAX_EMAIL_TEMPLATE_BYTES,
  buildEmailTemplateBundleText,
  emailTemplateVariableIssues,
  emailTemplateVariables,
  isSupportedEmailTemplate,
  isValidEmailTemplateDraft,
  parseEmailTemplateImportText,
  validateEmailTemplateImport,
} from './email-template-import'

const templateQueryKey = ['email-templates']

const emailEvents = [
  { id: 'verification', label: 'Email event: Verification' },
  { id: 'password_reset', label: 'Email event: Password reset' },
  { id: 'email_binding_new', label: 'Email event: New email binding' },
  {
    id: 'email_binding_old',
    label: 'Email event: Existing email confirmation',
  },
  { id: 'security_key', label: 'Email event: Security key' },
  { id: 'red_packet', label: 'Email event: Transfer confirmation' },
  { id: 'account_security', label: 'Email event: Account security' },
  { id: 'user_notification', label: 'Email event: User notification' },
  { id: 'ops_alert', label: 'Email event: Operations alert' },
  { id: 'ticket_update', label: 'Email event: Ticket update' },
  { id: 'security_audit', label: 'Email event: Security audit alert' },
  { id: 'topup_credited', label: 'Email event: Top-up credited' },
  { id: 'affiliate_commission', label: 'Email event: Referral commission' },
  { id: 'affiliate_withdrawal', label: 'Email event: Referral withdrawal' },
  { id: 'quota_time_warning', label: 'Email event: Balance time warning' },
] as const

const emailLanguages: Array<{
  value: EmailTemplateLanguage
  label: string
}> = [
  { value: 'zh-CN', label: 'Simplified Chinese' },
  { value: 'zh-TW', label: 'Traditional Chinese' },
  { value: 'en', label: 'English' },
]

function emailTemplateKey(event: string, language: EmailTemplateLanguage) {
  return `${event}\u0000${language}`
}

function buildTemplateUpdate(
  snapshot: EmailTemplateSnapshot,
  edits: Record<string, EmailTemplate>
) {
  const templates: EmailTemplate[] = []
  for (const item of snapshot.templates) {
    const edit = edits[emailTemplateKey(item.event, item.language)]
    // Saving a displayed default would break inheritance for this language.
    if (!edit && snapshot.inherited?.[item.event]?.includes(item.language)) {
      continue
    }
    templates.push(edit ?? item)
  }
  return { revision: snapshot.revision, templates }
}

export function EmailTemplatePanel() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [event, setEvent] = useState<string>('verification')
  const [language, setLanguage] = useState<EmailTemplateLanguage>('zh-CN')
  const [drafts, setDrafts] = useState<Record<string, EmailTemplate>>({})
  const [preview, setPreview] = useState<{ subject: string; html: string }>()
  const [testEmail, setTestEmail] = useState('')
  const [testConfirmationOpen, setTestConfirmationOpen] = useState(false)
  const [pendingImport, setPendingImport] = useState<EmailTemplate>()
  const [pendingImportBatch, setPendingImportBatch] =
    useState<EmailTemplate[]>()
  const importFileInput = useRef<HTMLInputElement>(null)

  const query = useQuery({
    queryKey: templateQueryKey,
    queryFn: getEmailTemplates,
    retry: false,
    gcTime: 0,
  })

  const current = useMemo(
    () =>
      query.data?.templates.find(
        (item) => item.event === event && item.language === language
      ),
    [event, language, query.data?.templates]
  )
  const defaultTemplate = useMemo(
    () =>
      query.data?.defaults.find(
        (item) => item.event === event && item.language === language
      ),
    [event, language, query.data?.defaults]
  )
  const activeKey = emailTemplateKey(event, language)
  const activeDraft = drafts[activeKey] ?? current ?? null
  const isInherited =
    query.data?.inherited?.[event]?.includes(language) ?? false

  const save = useMutation({
    mutationFn: updateEmailTemplates,
    retry: false,
    onSuccess: async (snapshot) => {
      client.setQueryData(templateQueryKey, snapshot)
      toast.success(t('Email template saved'))
    },
    onError: (error) =>
      handleServerError(error, t('Failed to save email template')),
  })
  const previewMutation = useMutation({
    mutationFn: previewEmailTemplate,
    retry: false,
    onSuccess: (result) => setPreview(result),
    onError: (error) =>
      handleServerError(error, t('Failed to preview email template')),
  })
  const testMutation = useMutation({
    mutationFn: testEmailTemplate,
    retry: false,
    onSuccess: () => {
      setTestConfirmationOpen(false)
      toast.success(t('Test email sent'))
    },
    onError: (error) =>
      handleServerError(error, t('Failed to send test email')),
  })

  const isBusy =
    save.isPending || previewMutation.isPending || testMutation.isPending
  const hasChanges =
    !!activeDraft &&
    !!current &&
    (isInherited ||
      activeDraft.subject !== current.subject ||
      activeDraft.html !== current.html)
  const unavailable =
    isAxiosError(query.error) && query.error.response?.status === 404
  const variables = emailTemplateVariables[event] ?? []
  const htmlBytes = activeDraft
    ? new TextEncoder().encode(activeDraft.html).byteLength
    : 0
  const htmlTooLarge = htmlBytes > MAX_EMAIL_TEMPLATE_BYTES
  const { missing, unknown } = activeDraft
    ? emailTemplateVariableIssues(activeDraft)
    : { missing: [], unknown: [] }
  const invalidDraft = !activeDraft || !isValidEmailTemplateDraft(activeDraft)
  const draftCount = Object.keys(drafts).length
  const allDraftsValid = Object.values(drafts).every(isValidEmailTemplateDraft)

  const importTemplateText = (text: string) => {
    try {
      const parsed = parseEmailTemplateImportText(text)
      const imported = validateEmailTemplateImport(
        parsed,
        query.data?.templates ?? []
      )
      if (imported.length === 1) {
        const draft = imported[0]
        const key = emailTemplateKey(draft.event, draft.language)
        const existing = drafts[key]
        const currentTemplate = query.data?.templates.find(
          (item) => emailTemplateKey(item.event, item.language) === key
        )
        if (
          existing &&
          currentTemplate &&
          (existing.html !== currentTemplate.html ||
            existing.subject !== currentTemplate.subject) &&
          (existing.html !== draft.html || existing.subject !== draft.subject)
        ) {
          setPendingImport(draft)
          return
        }
        loadTemplateDraft(draft)
        return
      }

      const hasUnsavedConflict = imported.some((draft) => {
        const key = emailTemplateKey(draft.event, draft.language)
        const existing = drafts[key]
        const currentTemplate = query.data?.templates.find(
          (item) => emailTemplateKey(item.event, item.language) === key
        )
        return (
          !!existing &&
          !!currentTemplate &&
          (existing.html !== currentTemplate.html ||
            existing.subject !== currentTemplate.subject) &&
          (existing.html !== draft.html || existing.subject !== draft.subject)
        )
      })
      if (hasUnsavedConflict) {
        setPendingImportBatch(imported)
        return
      }
      applyImportedTemplates(imported)
    } catch {
      toast.error(
        t(
          'The email template import is invalid. Check that the file or copied text is complete.'
        )
      )
    }
  }

  const pasteTemplate = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = e.clipboardData
      .getData('text/plain')
      .replaceAll('\r\n', '\n')
      .trimStart()
    if (
      !text.startsWith(EMAIL_TEMPLATE_IMPORT_PREFIX) &&
      !text.startsWith(EMAIL_TEMPLATE_BUNDLE_PREFIX) &&
      !/^(?:\[\s*)?\{\s*"/.test(text)
    ) {
      return
    }
    e.preventDefault()
    importTemplateText(text)
  }

  const importTemplateFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    if (!file) return
    try {
      importTemplateText(await file.text())
    } catch {
      toast.error(
        t(
          'The email template import is invalid. Check that the file or copied text is complete.'
        )
      )
    } finally {
      input.value = ''
    }
  }

  const exportTemplateBundle = () => {
    if (!templates.length) return
    const bundle = buildEmailTemplateBundleText(templates)
    const file = new Blob([bundle], { type: 'application/json;charset=utf-8' })
    const downloadURL = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = downloadURL
    link.download = 'new-api-email-templates.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(downloadURL), 0)
    toast.success(t('Email template bundle downloaded'))
  }

  const applyImportedTemplates = (imported: EmailTemplate[]) => {
    if (!query.data || imported.length === 0) return
    setDrafts((previous) => {
      const next = { ...previous }
      for (const item of imported) {
        next[emailTemplateKey(item.event, item.language)] = item
      }
      return next
    })
    selectTemplate(imported[0].event, imported[0].language)
    setPendingImport(undefined)
    setPendingImportBatch(undefined)
    toast.success(
      t(
        'Loaded {{count}} templates into drafts. Review and save them when ready.',
        {
          count: imported.length,
        }
      )
    )
  }

  const loadTemplateDraft = (incoming: EmailTemplate) => {
    const key = emailTemplateKey(incoming.event, incoming.language)
    selectTemplate(incoming.event, incoming.language)
    setDrafts((previous) => ({ ...previous, [key]: incoming }))
    setPendingImport(undefined)
    toast.success(t('Email template loaded. Review the draft before saving.'))
  }

  const selectTemplate = (
    nextEvent: string,
    nextLanguage: EmailTemplateLanguage
  ) => {
    setEvent(nextEvent)
    setLanguage(nextLanguage)
    setPreview(undefined)
  }

  const updateDraft = (values: Partial<EmailTemplateDraft>) => {
    if (activeDraft) {
      const draft = { ...activeDraft, ...values }
      setDrafts((previous) => {
        const next = { ...previous }
        if (draft.subject === current?.subject && draft.html === current.html) {
          delete next[activeKey]
        } else {
          next[activeKey] = draft
        }
        return next
      })
    }
    setPreview(undefined)
  }

  const saveDraft = async (nextDraft = activeDraft) => {
    if (!nextDraft || !query.data) return
    const key = emailTemplateKey(nextDraft.event, nextDraft.language)
    await save.mutateAsync(
      buildTemplateUpdate(query.data, { [key]: nextDraft })
    )
    setDrafts((previous) => {
      if (!previous[key]) return previous
      const next = { ...previous }
      delete next[key]
      return next
    })
  }

  const saveAllDrafts = async () => {
    if (!query.data || draftCount === 0 || !allDraftsValid) return
    try {
      await save.mutateAsync(buildTemplateUpdate(query.data, drafts))
      setDrafts({})
      setPreview(undefined)
    } catch {
      // Preserve drafts so the administrator can retry after the save error.
    }
  }

  const restoreDefault = async () => {
    if (!defaultTemplate) return
    setPreview(undefined)
    try {
      await saveDraft(defaultTemplate)
      toast.success(t('Default email template restored'))
    } catch {
      // Keep the current draft in place so a failed restore does not discard edits.
    }
  }

  const previewDraft = async () => {
    if (!activeDraft) return
    await previewMutation.mutateAsync({
      event: activeDraft.event,
      language: activeDraft.language,
      subject: activeDraft.subject,
      html: activeDraft.html,
    })
  }

  const confirmTestSend = async () => {
    if (!activeDraft || !testEmail.trim()) return
    await testMutation.mutateAsync({
      event: activeDraft.event,
      language: activeDraft.language,
      subject: activeDraft.subject,
      html: activeDraft.html,
      email: testEmail.trim(),
    })
  }

  if (unavailable) {
    return (
      <Card size='sm' className='min-w-0'>
        <CardHeader>
          <CardTitle>{t('Email templates')}</CardTitle>
          <CardDescription role='alert'>
            {t('Update the server to manage email templates.')}
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  if (query.isPending) {
    return (
      <Card size='sm' className='min-w-0'>
        <CardHeader>
          <CardTitle>{t('Email templates')}</CardTitle>
          <CardDescription>
            {t(
              'Customize the subject and HTML sent for each system email event.'
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p role='status' className='text-muted-foreground'>
            {t('Loading email templates...')}
          </p>
        </CardContent>
      </Card>
    )
  }

  if (query.isError || !activeDraft) {
    return (
      <Card size='sm' className='min-w-0'>
        <CardHeader>
          <CardTitle>{t('Email templates')}</CardTitle>
          <CardDescription role='alert' className='text-destructive'>
            {query.isError
              ? t('Failed to load email templates.')
              : t('Email template data is unavailable.')}
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const templates = query.data.templates.filter(isSupportedEmailTemplate)
  const defaults = query.data.defaults.filter(isSupportedEmailTemplate)
  const supportedEvents = new Set(templates.map((item) => item.event))
  const eventItems = emailEvents
    .filter((item) => supportedEvents.has(item.id))
    .map((item) => ({ value: item.id, label: t(item.label) }))
  const languageItems = emailLanguages
    .filter((item) =>
      templates.some(
        (template) =>
          template.event === event && template.language === item.value
      )
    )
    .map((item) => ({ value: item.value, label: t(item.label) }))
  const selectedEventLabel =
    eventItems.find((item) => item.value === event)?.label ?? event
  const selectedLanguageLabel =
    languageItems.find((item) => item.value === language)?.label ?? language

  return (
    <Card size='sm' className='min-w-0'>
      <CardHeader>
        <CardTitle>{t('Email templates')}</CardTitle>
        <CardDescription>
          {t(
            'Customize the subject and HTML sent for each system email event.'
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className='min-w-0 space-y-4'>
        <>
          <EmailTemplateCopy
            active={activeDraft}
            defaults={defaults}
            templates={templates.map(
              (item) =>
                drafts[emailTemplateKey(item.event, item.language)] ?? item
            )}
            events={eventItems}
            disabled={isBusy}
            valid={allDraftsValid}
          />
          <div className='grid min-w-0 gap-3 sm:grid-cols-2'>
            <div className='min-w-0 space-y-1.5'>
              <Label htmlFor='email-template-event'>{t('Email event')}</Label>
              <Select
                value={event}
                items={eventItems}
                onValueChange={(value) => {
                  if (!value) return
                  const available = templates.filter(
                    (item) => item.event === value
                  )
                  const next =
                    available.find((item) => item.language === language) ??
                    available[0]
                  if (next) selectTemplate(next.event, next.language)
                }}
              >
                <SelectTrigger
                  id='email-template-event'
                  className='w-full min-w-0'
                >
                  <SelectValue className='min-w-0 truncate'>
                    {selectedEventLabel}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {eventItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className='min-w-0 space-y-1.5'>
              <Label htmlFor='email-template-language'>
                {t('Template language')}
              </Label>
              <Select
                value={language}
                items={languageItems}
                onValueChange={(value) =>
                  value && selectTemplate(event, value as EmailTemplateLanguage)
                }
              >
                <SelectTrigger
                  id='email-template-language'
                  className='w-full min-w-0'
                >
                  <SelectValue className='min-w-0 truncate'>
                    {selectedLanguageLabel}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {languageItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {isInherited && (
            <p role='status' className='bg-muted rounded-md px-3 py-2 text-sm'>
              {t(
                'This language currently uses the user notification template. Save this template to use a dedicated email for this event.'
              )}
            </p>
          )}

          <div className='min-w-0 space-y-1.5'>
            <Label htmlFor='email-template-subject'>{t('Email subject')}</Label>
            <Input
              id='email-template-subject'
              value={activeDraft.subject}
              maxLength={500}
              disabled={isBusy}
              onChange={(change) =>
                updateDraft({ subject: change.target.value })
              }
            />
          </div>

          <div className='min-w-0 space-y-1.5'>
            <Label htmlFor='email-template-html'>{t('HTML template')}</Label>
            <Textarea
              id='email-template-html'
              onPaste={pasteTemplate}
              value={activeDraft.html}
              rows={12}
              spellCheck={false}
              disabled={isBusy}
              className='min-h-72 resize-y font-mono text-xs leading-relaxed'
              onChange={(change) => updateDraft({ html: change.target.value })}
            />
            <p className='text-muted-foreground text-xs' aria-live='polite'>
              {t('{{bytes}} / {{max}} UTF-8 bytes', {
                bytes: htmlBytes.toLocaleString(),
                max: MAX_EMAIL_TEMPLATE_BYTES.toLocaleString(),
              })}
            </p>
            {!htmlTooLarge && missing.length > 0 && (
              <p role='alert' className='text-destructive text-xs break-words'>
                {t(
                  'Email template for {{event}} ({{language}}) is missing {{variables}}.',
                  {
                    event: t(
                      emailEvents.find((item) => item.id === event)?.label ??
                        event
                    ),
                    language,
                    variables: missing.join(', '),
                  }
                )}
              </p>
            )}
            {!htmlTooLarge && unknown.length > 0 && (
              <p role='alert' className='text-destructive text-xs break-words'>
                {t('Unsupported')} · {unknown.join(', ')}
              </p>
            )}
            {htmlTooLarge && (
              <p role='alert' className='text-destructive text-xs'>
                {t(
                  'HTML template is too large. Reduce it to 65,536 UTF-8 bytes or less.'
                )}
              </p>
            )}
            <p className='text-muted-foreground text-xs'>
              {t(
                'Paste one template, a bundle, or multiple template blocks here. Event and language automatically load the matching drafts.'
              )}
            </p>
            <div className='flex flex-wrap gap-2 pt-1'>
              <input
                ref={importFileInput}
                aria-label={t('Import template file')}
                type='file'
                accept='.txt,.json,text/plain,application/json'
                className='sr-only'
                onChange={(change) => void importTemplateFile(change)}
              />
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={isBusy}
                onClick={() => importFileInput.current?.click()}
              >
                <Upload aria-hidden='true' />
                {t('Import template file')}
              </Button>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={isBusy || !templates.length}
                onClick={exportTemplateBundle}
              >
                <Download aria-hidden='true' />
                {t('Export full template bundle')}
              </Button>
            </div>
            <p className='text-muted-foreground text-xs'>
              {t(
                'The exported file includes all current event and language templates and can be imported here later. Imports load drafts and do not save or send email.'
              )}
            </p>
          </div>

          <div className='space-y-2'>
            <p className='text-sm font-medium'>{t('Available variables')}</p>
            <div className='flex flex-wrap gap-1.5'>
              {variables.map((variable) => (
                <code
                  key={variable}
                  className='bg-muted rounded border px-1.5 py-1 text-xs'
                >
                  {'{{.'}
                  {variable}
                  {'}}'}
                </code>
              ))}
            </div>
          </div>

          <div className='flex flex-wrap items-center gap-2 border-t pt-3'>
            <Button
              type='button'
              size='sm'
              disabled={!hasChanges || invalidDraft || isBusy}
              onClick={() => void saveDraft()}
            >
              <Save aria-hidden='true' />
              {t('Save template')}
            </Button>
            {draftCount > 1 && (
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={isBusy || !allDraftsValid}
                onClick={() => void saveAllDrafts()}
              >
                <Save aria-hidden='true' />
                {t('Save all drafts ({{count}})', { count: draftCount })}
              </Button>
            )}
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={isBusy || invalidDraft}
              onClick={() => void previewDraft()}
            >
              <Eye aria-hidden='true' />
              {t('Preview')}
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={isBusy || !defaultTemplate}
              onClick={() => void restoreDefault()}
            >
              <RotateCcw aria-hidden='true' />
              {t('Restore default')}
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={isBusy || invalidDraft}
              onClick={() => setTestConfirmationOpen(true)}
            >
              <Send aria-hidden='true' />
              {t('Send test email')}
            </Button>
            <span className='text-muted-foreground min-w-0 text-xs'>
              {t('A real email is sent only after you confirm the recipient.')}
            </span>
          </div>

          {preview && (
            <section
              aria-label={t('Email template preview')}
              className='min-w-0 space-y-2 border-t pt-3'
            >
              <p className='text-sm font-medium'>
                {t('Email template preview')}
              </p>
              <p className='text-muted-foreground text-xs break-words'>
                {t('Preview subject')}: {preview.subject}
              </p>
              <iframe
                title={t('Email template preview')}
                sandbox=''
                srcDoc={preview.html}
                className='h-80 w-full rounded border bg-white'
              />
            </section>
          )}

          <ConfirmDialog
            open={!!pendingImport}
            onOpenChange={(open) => {
              if (!open) setPendingImport(undefined)
            }}
            title={t('Discard unsaved changes?')}
            desc={
              pendingImport ? (
                <span className='block min-w-0 space-y-1 [overflow-wrap:anywhere]'>
                  <span className='block'>
                    {t('Email event')}
                    {' · '}
                    {t(
                      emailEvents.find(
                        (item) => item.id === pendingImport.event
                      )?.label ?? pendingImport.event
                    )}{' '}
                    ({pendingImport.language})
                  </span>
                  <span className='block'>
                    {t('Email subject')}
                    {' · '}
                    {pendingImport.subject}
                  </span>
                </span>
              ) : (
                ''
              )
            }
            confirmText={t('Replace')}
            handleConfirm={() => {
              if (pendingImport) loadTemplateDraft(pendingImport)
            }}
          />

          <ConfirmDialog
            open={!!pendingImportBatch}
            onOpenChange={(open) => {
              if (!open) setPendingImportBatch(undefined)
            }}
            title={t('Discard unsaved changes?')}
            desc={t(
              'This bundle will replace unsaved drafts for matching events and languages.'
            )}
            confirmText={t('Replace')}
            handleConfirm={() => {
              if (pendingImportBatch) applyImportedTemplates(pendingImportBatch)
            }}
          />

          <ConfirmDialog
            open={testConfirmationOpen}
            title={t('Confirm test email')}
            desc={t(
              'This sends a real email using the current draft to the address below.'
            )}
            confirmText={t('Send test email')}
            onOpenChange={setTestConfirmationOpen}
            disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail.trim())}
            isLoading={testMutation.isPending}
            handleConfirm={() => void confirmTestSend()}
          >
            <div className='space-y-1.5'>
              <Label htmlFor='email-template-test-recipient'>
                {t('Test recipient')}
              </Label>
              <Input
                id='email-template-test-recipient'
                type='email'
                autoComplete='email'
                maxLength={254}
                value={testEmail}
                onChange={(change) => setTestEmail(change.target.value)}
              />
            </div>
          </ConfirmDialog>
        </>
      </CardContent>
    </Card>
  )
}
