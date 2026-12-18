import { Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { MultiSelect, type Option } from '@/components/multi-select'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'

import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

type StatusBoardTheme = {
  categoryName: string
  groups: string[]
}

type GroupsResponse = {
  success?: boolean
  data?: string[]
  message?: string
}

function parseThemes(data: string): StatusBoardTheme[] {
  try {
    const parsed = JSON.parse(data || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => ({
        categoryName: String(item?.categoryName || '').trim(),
        groups: Array.isArray(item?.groups)
          ? item.groups
              .map((group: unknown) => String(group).trim())
              .filter(Boolean)
          : [],
      }))
      .filter((item) => item.categoryName)
  } catch {
    return []
  }
}

export function StatusBoardSection({
  data,
  showOverallSuccessRate,
}: {
  data: string
  showOverallSuccessRate: boolean
}) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const [themes, setThemes] = useState<StatusBoardTheme[]>(() =>
    parseThemes(data)
  )
  const [availableGroups, setAvailableGroups] = useState<string[]>([])
  const [newThemeName, setNewThemeName] = useState('')
  const [showOverall, setShowOverall] = useState(showOverallSuccessRate)
  const groupOptions: Option[] = availableGroups.map((group) => ({
    label: group,
    value: group,
  }))

  useEffect(() => setThemes(parseThemes(data)), [data])
  useEffect(
    () => setShowOverall(showOverallSuccessRate),
    [showOverallSuccessRate]
  )

  useEffect(() => {
    let ignore = false
    api
      .get<GroupsResponse>('/api/channel/groups', {
        skipErrorHandler: true,
        disableDuplicate: true,
      })
      .then((response) => {
        if (!ignore) setAvailableGroups(response.data.data || [])
      })
      .catch(() => {
        if (!ignore) setAvailableGroups([])
      })
    return () => {
      ignore = true
    }
  }, [])

  const addTheme = () => {
    const name = newThemeName.trim()
    if (!name) {
      toast.error(t('Theme name is required'))
      return
    }
    if (themes.some((theme) => theme.categoryName === name)) {
      toast.error(t('Theme name already exists'))
      return
    }
    setThemes((current) => [...current, { categoryName: name, groups: [] }])
    setNewThemeName('')
  }

  const renameTheme = (index: number, categoryName: string) => {
    setThemes((current) =>
      current.map((theme, themeIndex) =>
        themeIndex === index ? { ...theme, categoryName } : theme
      )
    )
  }

  const removeTheme = (index: number) => {
    setThemes((current) =>
      current.filter((_, themeIndex) => themeIndex !== index)
    )
  }

  const save = async () => {
    const normalized = themes
      .map((theme) => ({
        categoryName: theme.categoryName.trim(),
        groups: theme.groups.filter(Boolean),
      }))
      .filter((theme) => theme.categoryName && theme.groups.length > 0)

    if (normalized.length === 0) {
      toast.error(t('Add at least one theme and one group'))
      return
    }

    try {
      await updateOption.mutateAsync({
        key: 'console_setting.status_board_groups',
        value: JSON.stringify(normalized),
      })
      await updateOption.mutateAsync({
        key: 'console_setting.status_board_show_overall_success_rate',
        value: String(showOverall),
      })
      toast.success(t('Setting saved'))
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t('Failed to save setting')
      )
    }
  }

  return (
    <SettingsSection title={t('Public Status Board')}>
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Create a top-level theme and assign existing monitor groups to it.'
          )}
        </p>

        <div className='border-border bg-card rounded-xl border p-4'>
          <div className='flex flex-col gap-3 sm:flex-row sm:items-end'>
            <Input
              className='sm:flex-1'
              value={newThemeName}
              onChange={(event) => setNewThemeName(event.target.value)}
              placeholder={t('Theme name, for example Codex')}
              onKeyDown={(event) => {
                if (event.key === 'Enter') addTheme()
              }}
            />
            <Button type='button' onClick={addTheme}>
              <Plus className='mr-2 size-4' />
              {t('Add theme')}
            </Button>
            <div className='flex items-center justify-between gap-3 rounded-lg border px-3 py-2 sm:min-w-64'>
              <span className='text-sm'>{t('Overall success rate')}</span>
              <Switch checked={showOverall} onCheckedChange={setShowOverall} />
            </div>
          </div>
        </div>

        <div className='space-y-3'>
          {themes.length === 0 ? (
            <div className='text-muted-foreground border-border rounded-xl border border-dashed p-6 text-center text-sm'>
              {t('No status board themes yet')}
            </div>
          ) : (
            themes.map((theme, themeIndex) => (
              <div
                key={`${theme.categoryName}-${themeIndex}`}
                className='border-border bg-card rounded-xl border p-4'
              >
                <div className='flex flex-col gap-3 sm:flex-row sm:items-center'>
                  <div className='min-w-0 flex-1'>
                    <div className='text-muted-foreground mb-1 text-xs font-medium'>
                      {t('Theme name')}
                    </div>
                    <Input
                      value={theme.categoryName}
                      onChange={(event) =>
                        renameTheme(themeIndex, event.target.value)
                      }
                    />
                  </div>
                  <Badge variant='secondary' className='w-fit'>
                    {theme.groups.length} {t('components')}
                  </Badge>
                  <Button
                    tone='danger'
                    type='button'
                    variant='outline'
                    size='icon'
                    onClick={() => removeTheme(themeIndex)}
                    aria-label={t('Remove theme')}
                  >
                    <Trash2 className='size-4' />
                  </Button>
                </div>

                <div className='mt-3'>
                  <MultiSelect
                    options={groupOptions}
                    selected={theme.groups}
                    onChange={(groups) =>
                      setThemes((current) =>
                        current.map((item, index) =>
                          index === themeIndex ? { ...item, groups } : item
                        )
                      )
                    }
                    placeholder={t('Select monitor groups')}
                    emptyText={t('No available monitor groups')}
                    maxVisibleChips={6}
                  />
                </div>
              </div>
            ))
          )}
        </div>

        <Button
          onClick={save}
          disabled={updateOption.isPending}
        >
          <Save className='mr-2 size-4' />
          {updateOption.isPending ? t('Saving...') : t('Save Settings')}
        </Button>
      </div>
    </SettingsSection>
  )
}
