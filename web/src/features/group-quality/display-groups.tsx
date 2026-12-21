/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { Group } from './quality'

const path = '/api/channel/quality/display-groups'
type Selection = string[] | null
type Settings = {
  groups: Pick<Group, 'key' | 'name'>[]
  published_groups: Selection
}

export function DisplayGroups({ userId }: { userId: number }) {
  const { t, i18n } = useTranslation()
  const client = useQueryClient()
  const queryKey = ['quality-display-groups', userId, i18n.language]
  const query = useQuery({
    queryKey,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const { data } = await api.get<{ success: boolean; data: Settings }>(
        path,
        { signal, disableDuplicate: true, skipErrorHandler: true }
      )
      return requireServerSuccess(data).data
    },
  })
  // null follows the test plan, while [] deliberately publishes no groups.
  const [draft, setDraft] = useState<Selection>()
  const save = useMutation({
    mutationFn: async (selection: Selection) => {
      const { data } = await api.put(path, { published_groups: selection })
      requireServerSuccess(data)
    },
    onSuccess: async (_, selection) => {
      client.setQueryData<Settings>(queryKey, (prev) =>
        prev ? { ...prev, published_groups: selection } : prev
      )
      setDraft(undefined)
      await client.invalidateQueries({ queryKey: ['group-quality'] })
      toast.success(t('Settings saved'))
    },
    onError: () => toast.error(t('Save failed')),
  })
  if (query.isPending) return <p role='status'>{t('Loading')}</p>
  if (query.isError) {
    return (
      <div role='alert' className='flex items-center justify-between gap-2'>
        {t('Failed to load data')}
        <Button
          variant='outline'
          size='sm'
          onClick={() => void query.refetch()}
        >
          {t('Retry')}
        </Button>
      </div>
    )
  }

  const { groups, published_groups: saved } = query.data
  const selection = draft === undefined ? saved : draft
  const all = groups.map(({ key }) => key)
  const checked = selection ?? all
  const dirty =
    selection !== saved &&
    (selection === null ||
      saved === null ||
      selection.length !== saved.length ||
      selection.some((key) => !saved.includes(key)))
  return (
    <fieldset className='min-w-0 space-y-3'>
      <legend className='mb-2 font-medium'>{t('Groups to display')}</legend>
      {groups.length === 0 ? (
        <p className='text-muted-foreground text-xs'>
          {t('Select groups in the quality test settings first.')}
        </p>
      ) : (
        <>
          <Label className='justify-between gap-2 text-xs'>
            {t('Automatically include new groups')}
            <Switch
              checked={selection === null}
              disabled={save.isPending}
              onCheckedChange={(auto) => setDraft(auto ? null : all)}
            />
          </Label>
          <div className='max-h-[35dvh] divide-y overflow-y-auto rounded-md border'>
            {groups.map(({ key, name }) => (
              <Label
                key={key}
                className='hover:bg-muted/50 flex cursor-pointer items-center gap-2.5 px-3 py-2.5'
              >
                <Checkbox
                  checked={checked.includes(key)}
                  disabled={save.isPending}
                  onCheckedChange={(enabled) =>
                    setDraft(
                      enabled
                        ? [...checked, key]
                        : checked.filter((value) => value !== key)
                    )
                  }
                />
                <span className='min-w-0 flex-1 wrap-anywhere'>
                  {name || key}
                </span>
                {name && name !== key && (
                  <span
                    className='text-muted-foreground max-w-[40%] truncate text-xs'
                    title={key}
                  >
                    {key}
                  </span>
                )}
              </Label>
            ))}
          </div>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <span className='text-muted-foreground text-xs'>
              {t('{{count}} / {{max}} groups selected', {
                count: checked.length,
                max: groups.length,
              })}
            </span>
            <Button
              size='sm'
              disabled={!dirty || save.isPending}
              onClick={() => save.mutate(selection)}
            >
              {t('Save changes')}
            </Button>
          </div>
        </>
      )}
    </fieldset>
  )
}
