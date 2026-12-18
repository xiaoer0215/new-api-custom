import { Plus, Save, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

type EndpointItem = { id: number; url: string; is_default?: boolean }

function parseEndpoints(value: string): EndpointItem[] {
  try {
    const parsed = JSON.parse(value || '[]')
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

function normalizeUrl(value: string) {
  return value.trim().replace(/\/+$/, '')
}

export function ApiEndpointsSection({ data }: { data: string }) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const initial = useMemo(() => parseEndpoints(data), [data])
  const [items, setItems] = useState<EndpointItem[]>(initial)
  const [dirty, setDirty] = useState(false)

  const updateItem = (id: number, url: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, url } : item))
    )
    setDirty(true)
  }

  const addItem = () => {
    if (items.length >= 2) return
    setItems((prev) => [
      ...prev,
      { id: Date.now(), url: '', is_default: prev.length === 0 },
    ])
    setDirty(true)
  }

  const removeItem = (id: number) => {
    setItems((prev) =>
      prev
        .filter((item) => item.id !== id)
        .map((item, index) => ({ ...item, is_default: index === 0 }))
    )
    setDirty(true)
  }

  const save = async () => {
    const normalized = items
      .map((item) => normalizeUrl(item.url))
      .filter(Boolean)
      .slice(0, 2)
      .map((url, index) => ({ id: index + 1, url, is_default: index === 0 }))

    try {
      await updateOption.mutateAsync({
        key: 'console_setting.api_endpoints',
        value: JSON.stringify(normalized),
      })
      setItems(normalized)
      setDirty(false)
      toast.success(t('Setting saved'))
    } catch {
      toast.error(t('Failed to save setting'))
    }
  }

  return (
    <SettingsSection title={t('API Endpoints')}>
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Configure up to two API endpoints. The first endpoint is marked as the default and is used by CC Switch imports.'
          )}
        </p>
        <div className='space-y-3'>
          {items.map((item, index) => (
            <div key={item.id} className='flex items-center gap-2'>
              <div className='min-w-0 flex-1'>
                <Input
                  value={item.url}
                  onChange={(event) => updateItem(item.id, event.target.value)}
                  placeholder='https://api.example.com'
                  aria-label={index === 0 ? t('Default') : t('API Endpoint')}
                />
              </div>
              <span className='text-muted-foreground w-20 shrink-0 text-xs'>
                {index === 0 ? t('Default') : t('API Endpoint')}
              </span>
              <Button
                tone='danger'
                type='button'
                variant='ghost'
                size='icon'
                onClick={() => removeItem(item.id)}
                aria-label={t('Delete')}
              >
                <Trash2 className='size-4' />
              </Button>
            </div>
          ))}
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={addItem}
            disabled={items.length >= 2}
          >
            <Plus className='mr-2 size-4' />
            {t('Add API Endpoint')}
          </Button>
          <Button
            type='button'
            size='sm'
            onClick={save}
            disabled={!dirty || updateOption.isPending}
          >
            <Save className='mr-2 size-4' />
            {updateOption.isPending ? t('Saving...') : t('Save Settings')}
          </Button>
        </div>
      </div>
    </SettingsSection>
  )
}
