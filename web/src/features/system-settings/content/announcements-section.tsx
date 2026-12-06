import { Eye, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { DashboardAnnouncementDialog } from '@/features/dashboard/components/overview/dashboard-announcement-dialog'
import { getPreviewText } from '@/features/dashboard/lib'
import { announcementLanguages } from '@/features/dashboard/lib/announcement-languages'
import {
  INTERFACE_LANGUAGE_OPTIONS,
  type InterfaceLanguageCode,
} from '@/i18n/languages'
import dayjs from '@/lib/dayjs'
import { handleServerError } from '@/lib/handle-server-error'

import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'
import { AnnouncementContentEditor } from './announcement-content-editor'
import { AnnouncementPolish } from './announcement-polish'

type Announcement = {
  languages?: InterfaceLanguageCode[]
  id: number
  content: string
  content_en?: string
  content_zh_tw?: string
  title?: string
  title_en?: string
  title_zh_tw?: string
  summary?: string
  summary_en?: string
  summary_zh_tw?: string
  action?: string
  action_en?: string
  action_zh_tw?: string
  href?: string
  publishDate: string
  type: 'default' | 'ongoing' | 'success' | 'warning' | 'error'
  extra?: string
}

type AnnouncementsSectionProps = {
  enabled: boolean
  data: string
  dataEn?: string
  dataZhTw?: string
}

function parseList(value?: string): Announcement[] {
  try {
    const parsed = JSON.parse(value || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.map((item, index) => ({
      id: Number(item?.id) || index + 1,
      languages: announcementLanguages(item?.languages),
      content: String(item?.content || ''),
      content_en: String(item?.content_en || ''),
      content_zh_tw: String(item?.content_zh_tw || ''),
      title: String(item?.title || ''),
      title_en: String(item?.title_en || ''),
      title_zh_tw: String(item?.title_zh_tw || ''),
      summary: String(item?.summary || ''),
      summary_en: String(item?.summary_en || ''),
      summary_zh_tw: String(item?.summary_zh_tw || ''),
      action: String(item?.action || ''),
      action_en: String(item?.action_en || ''),
      action_zh_tw: String(item?.action_zh_tw || ''),
      href: String(item?.href || ''),
      publishDate: String(item?.publishDate || new Date().toISOString()),
      type: item?.type || 'default',
      extra: String(item?.extra || ''),
    }))
  } catch {
    return []
  }
}

function mergeAnnouncements(
  base: Announcement[],
  en: Announcement[],
  zhTw: Announcement[]
) {
  const map = new Map<number, Announcement>()
  for (const item of base) map.set(item.id, { ...item })
  for (const item of zhTw) {
    const current = map.get(item.id) || item
    map.set(item.id, {
      ...current,
      content_zh_tw:
        item.content || item.content_zh_tw || current.content_zh_tw,
      title_zh_tw: item.title || item.title_zh_tw || current.title_zh_tw,
      summary_zh_tw:
        item.summary || item.summary_zh_tw || current.summary_zh_tw,
      action_zh_tw: item.action || item.action_zh_tw || current.action_zh_tw,
    })
  }
  for (const item of en) {
    const current = map.get(item.id) || item
    map.set(item.id, {
      ...current,
      content_en: item.content || item.content_en || current.content_en,
      title_en: item.title || item.title_en || current.title_en,
      summary_en: item.summary || item.summary_en || current.summary_en,
      action_en: item.action || item.action_en || current.action_en,
    })
  }
  return [...map.values()].sort(
    (a, b) =>
      new Date(b.publishDate).getTime() - new Date(a.publishDate).getTime()
  )
}

function serialize(list: Announcement[], lang: 'base' | 'en' | 'zh_tw') {
  const localized = (
    item: Announcement,
    field: 'content' | 'title' | 'summary' | 'action'
  ) => {
    if (item.languages) {
      if (lang === 'en' && item.languages.length === 2) {
        return item[`${field}_en`] ?? ''
      }
      return item[field] ?? ''
    }
    if (lang === 'en') return item[`${field}_en`] || item[field] || ''
    return item[`${field}_zh_tw`] || item[field] || item[`${field}_en`] || ''
  }
  return JSON.stringify(
    list.map((item, index) => ({
      id: item.id || index + 1,
      languages: item.languages,
      content: localized(item, 'content'),
      title: localized(item, 'title'),
      summary: localized(item, 'summary'),
      action: localized(item, 'action'),
      href: item.href || '',
      publishDate: item.publishDate,
      type: item.type || 'default',
      extra: item.extra || '',
    }))
  )
}

const emptyDraft = (): Announcement => ({
  id: Date.now(),
  content: '',
  content_en: '',
  content_zh_tw: '',
  publishDate: new Date().toISOString(),
  type: 'default',
  extra: '',
})

export function AnnouncementsSection({
  enabled,
  data,
  dataEn,
  dataZhTw,
}: AnnouncementsSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const initial = useMemo(
    () =>
      mergeAnnouncements(
        parseList(data),
        parseList(dataEn),
        parseList(dataZhTw)
      ),
    [data, dataEn, dataZhTw]
  )
  const [items, setItems] = useState<Announcement[]>(initial)
  const [enabledDraft, setEnabledDraft] = useState(enabled)
  const [editing, setEditing] = useState<Announcement | null>(null)
  const [dirty, setDirty] = useState(false)
  const previousInitial = useRef(initial)
  const [previewLanguage, setPreviewLanguage] = useState<'en' | 'zh_tw' | null>(
    null
  )

  useEffect(() => {
    if (previousInitial.current === initial) return
    previousInitial.current = initial
    if (!dirty) setItems(initial)
  }, [initial, dirty])
  useEffect(() => setEnabledDraft(enabled), [enabled])

  const save = async () => {
    try {
      await updateOption.mutateAsync({
        key: 'console_setting.announcements',
        value: serialize(items, 'base'),
      })
      await updateOption.mutateAsync({
        key: 'console_setting.announcements_zh_tw',
        value: serialize(items, 'zh_tw'),
      })
      await updateOption.mutateAsync({
        key: 'console_setting.announcements_en',
        value: serialize(items, 'en'),
      })
      setDirty(false)
      toast.success(t('Announcements saved successfully'))
    } catch (error) {
      handleServerError(error, t('Failed to save announcements'))
    }
  }

  const saveEditing = () => {
    if (!editing) return
    if (
      !(
        editing.content_zh_tw ||
        editing.content ||
        editing.content_en
      )?.trim() ||
      (editing.languages &&
        (!(editing.content_zh_tw || editing.content)?.trim() ||
          (editing.languages.length === 2 && !editing.content_en?.trim())))
    ) {
      toast.error(t('Content is required'))
      return
    }
    setItems((prev) => {
      const exists = prev.some((item) => item.id === editing.id)
      const next = exists
        ? prev.map((item) => (item.id === editing.id ? editing : item))
        : [editing, ...prev]
      return next.sort(
        (a, b) =>
          new Date(b.publishDate).getTime() - new Date(a.publishDate).getTime()
      )
    })
    setDirty(true)
    setEditing(null)
  }

  const primary = INTERFACE_LANGUAGE_OPTIONS.find(
    (option) => option.code === editing?.languages?.[0]
  )?.label
  const secondary = INTERFACE_LANGUAGE_OPTIONS.find(
    (option) => option.code === editing?.languages?.[1]
  )?.label
  const showSecond = !editing?.languages || editing.languages.length === 2
  return (
    <SettingsSection title={t('Announcements')}>
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex flex-wrap gap-2'>
            <Button size='sm' onClick={() => setEditing(emptyDraft())}>
              <Plus className='mr-2 size-4' />
              {t('Add Announcement')}
            </Button>
            <Button
              size='sm'
              variant='secondary'
              disabled={!dirty || updateOption.isPending}
              onClick={save}
            >
              <Save className='mr-2 size-4' />
              {updateOption.isPending ? t('Saving...') : t('Save Settings')}
            </Button>
          </div>
          <label className='flex items-center gap-2 text-sm'>
            <span>{t('Enabled')}</span>
            <Switch
              checked={enabledDraft}
              onCheckedChange={async (checked) => {
                setEnabledDraft(checked)
                await updateOption.mutateAsync({
                  key: 'console_setting.announcements_enabled',
                  value: checked,
                })
              }}
            />
          </label>
        </div>

        {editing ? (
          <div className='bg-card space-y-4 rounded-md border p-4'>
            <AnnouncementPolish
              key={editing.id}
              languages={editing.languages}
              initialDraft={
                editing.content_zh_tw ||
                editing.content ||
                editing.content_en ||
                ''
              }
              action={
                editing.action_zh_tw || editing.action || editing.action_en
              }
              onApply={(languages, [first, second]) =>
                setEditing(
                  (current) =>
                    current && {
                      ...current,
                      languages,
                      title: first.title,
                      title_zh_tw: first.title,
                      summary: first.summary,
                      summary_zh_tw: first.summary,
                      content: first.content,
                      content_zh_tw: first.content,
                      action: first.action,
                      action_zh_tw: first.action,
                      title_en: second?.title ?? '',
                      summary_en: second?.summary ?? '',
                      content_en: second?.content ?? '',
                      action_en: second?.action ?? '',
                    }
                )
              }
            />
            <div className='grid gap-3 md:grid-cols-2'>
              <div className='space-y-2 md:col-span-2'>
                <label className='block space-y-2 text-sm font-medium'>
                  <span>
                    {primary
                      ? `${primary} · ${t('Title')}`
                      : t('Chinese announcement title')}
                  </span>
                  <Input
                    value={editing.title_zh_tw || editing.title || ''}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        title: event.target.value,
                        title_zh_tw: event.target.value,
                      })
                    }
                  />
                </label>
                <label className='block space-y-2 text-sm font-medium'>
                  <span>
                    {primary
                      ? `${primary} · ${t('Summary')}`
                      : t('Chinese announcement summary')}
                  </span>
                  <Input
                    value={editing.summary_zh_tw || editing.summary || ''}
                    onChange={(event) =>
                      setEditing({
                        ...editing,
                        summary: event.target.value,
                        summary_zh_tw: event.target.value,
                      })
                    }
                  />
                </label>
                <AnnouncementContentEditor
                  label={
                    primary
                      ? `${primary} · ${t('Content')}`
                      : t('Chinese announcement content')
                  }
                  value={editing.content_zh_tw || editing.content}
                  onChange={(value) =>
                    setEditing({
                      ...editing,
                      content_zh_tw: value,
                      content: value,
                    })
                  }
                  placeholder={
                    primary
                      ? undefined
                      : t(
                          'Shown when the language is Simplified Chinese or Traditional Chinese'
                        )
                  }
                />
              </div>
              {showSecond && (
                <div className='space-y-2 md:col-span-2'>
                  <label className='block space-y-2 text-sm font-medium'>
                    <span>
                      {secondary
                        ? `${secondary} · ${t('Title')}`
                        : t('English announcement title')}
                    </span>
                    <Input
                      value={editing.title_en || ''}
                      onChange={(event) =>
                        setEditing({ ...editing, title_en: event.target.value })
                      }
                    />
                  </label>
                  <label className='block space-y-2 text-sm font-medium'>
                    <span>
                      {secondary
                        ? `${secondary} · ${t('Summary')}`
                        : t('English announcement summary')}
                    </span>
                    <Input
                      value={editing.summary_en || ''}
                      onChange={(event) =>
                        setEditing({
                          ...editing,
                          summary_en: event.target.value,
                        })
                      }
                    />
                  </label>
                  <AnnouncementContentEditor
                    label={
                      secondary
                        ? `${secondary} · ${t('Content')}`
                        : t('English announcement content')
                    }
                    value={editing.content_en || ''}
                    onChange={(value) =>
                      setEditing({ ...editing, content_en: value })
                    }
                    placeholder={
                      secondary
                        ? undefined
                        : t('Shown for English and all other languages')
                    }
                  />
                </div>
              )}
              <Input
                aria-label={t('Published:')}
                value={editing.publishDate}
                onChange={(event) =>
                  setEditing({ ...editing, publishDate: event.target.value })
                }
                placeholder={new Date().toISOString()}
              />
              <NativeSelect
                aria-label={t('Type')}
                value={editing.type}
                onChange={(event) =>
                  setEditing({
                    ...editing,
                    type: event.target.value as Announcement['type'],
                  })
                }
              >
                <option value='default'>{t('General announcement')}</option>
                <option value='ongoing'>{t('In progress')}</option>
                <option value='success'>{t('Success')}</option>
                <option value='warning'>{t('Warning')}</option>
                <option value='error'>{t('Error')}</option>
              </NativeSelect>
              <Input
                value={editing.action_zh_tw || editing.action || ''}
                aria-label={
                  primary
                    ? `${primary} · ${t('Action')}`
                    : t('Chinese announcement action')
                }
                placeholder={t('Optional action button label')}
                onChange={(event) =>
                  setEditing({
                    ...editing,
                    action: event.target.value,
                    action_zh_tw: event.target.value,
                  })
                }
              />
              {showSecond && (
                <Input
                  value={editing.action_en || ''}
                  aria-label={
                    secondary
                      ? `${secondary} · ${t('Action')}`
                      : t('English announcement action')
                  }
                  placeholder={t('Optional action button label')}
                  onChange={(event) =>
                    setEditing({ ...editing, action_en: event.target.value })
                  }
                />
              )}
              <Input
                className='md:col-span-2'
                value={editing.href || ''}
                aria-label={t('Announcement link URL')}
                placeholder={t(
                  'Optional URL: /wallet, #models or https://example.com'
                )}
                onChange={(event) =>
                  setEditing({ ...editing, href: event.target.value })
                }
              />
            </div>
            <AnnouncementContentEditor
              label={t('Additional Information')}
              value={editing.extra || ''}
              onChange={(value) => setEditing({ ...editing, extra: value })}
            />
            <div className='flex flex-wrap gap-2'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => setPreviewLanguage('zh_tw')}
              >
                <Eye aria-hidden='true' />
                {primary
                  ? `${primary} · ${t('Preview')}`
                  : t('Preview Chinese announcement')}
              </Button>
              {showSecond && (
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  onClick={() => setPreviewLanguage('en')}
                >
                  <Eye aria-hidden='true' />
                  {secondary
                    ? `${t('Preview')} · ${secondary}`
                    : t('Preview English announcement')}
                </Button>
              )}
              <Button size='sm' onClick={saveEditing}>
                {t('Save')}
              </Button>
              <Button
                size='sm'
                variant='outline'
                onClick={() => setEditing(null)}
              >
                {t('Cancel')}
              </Button>
            </div>
          </div>
        ) : null}

        <div className='space-y-2'>
          {items.length === 0 ? (
            <div className='text-muted-foreground rounded-xl border p-6 text-center text-sm'>
              {t(
                'No announcements yet. Click "Add Announcement" to create one.'
              )}
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className='flex items-start justify-between gap-3 rounded-xl border p-4'
              >
                <div className='min-w-0 space-y-1'>
                  <div className='font-medium'>
                    {item.title_zh_tw ||
                      item.title ||
                      getPreviewText(
                        item.content_zh_tw ||
                          item.content ||
                          item.content_en ||
                          ''
                      )}
                  </div>
                  {item.content_en &&
                  (!item.languages || item.languages.length === 2) ? (
                    <div className='text-muted-foreground text-sm'>
                      {item.title_en || getPreviewText(item.content_en)}
                    </div>
                  ) : null}
                  <div className='text-muted-foreground text-xs'>
                    {dayjs(item.publishDate).format('YYYY-MM-DD HH:mm:ss')}
                  </div>
                </div>
                <div className='flex shrink-0 gap-1'>
                  <Button
                    size='sm'
                    variant='outline'
                    onClick={() => setEditing(item)}
                  >
                    {t('Edit')}
                  </Button>
                  <Button
                    size='sm'
                    variant='destructive'
                    onClick={() => {
                      setItems((prev) => prev.filter((x) => x.id !== item.id))
                      setDirty(true)
                    }}
                  >
                    <Trash2 className='size-4' />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      {editing && previewLanguage && (
        <DashboardAnnouncementDialog
          open
          preview
          onOpenChange={(open) => {
            if (!open) setPreviewLanguage(null)
          }}
          announcements={[
            {
              ...editing,
              content: editing[`content_${previewLanguage}`] || editing.content,
              title: editing[`title_${previewLanguage}`] || editing.title,
              summary: editing[`summary_${previewLanguage}`] || editing.summary,
              action: editing[`action_${previewLanguage}`] || editing.action,
            },
          ]}
          index={0}
          onIndexChange={() => {}}
        />
      )}
    </SettingsSection>
  )
}
