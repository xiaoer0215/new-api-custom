import { useQuery, useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'

import { qualityData } from './api'

type Config = {
  enabled: boolean
  groups: string[]
  block_groups: string[]
  group?: string
  models: string[]
  hours: number
  prompt: string
}
type Settings = {
  config: Config
  default_prompt: string
  abilities: { channel_id: number; group: string; model: string }[]
}
export function QualitySettings() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const settings = useQuery({
    queryKey: ['quality-settings'],
    queryFn: () => qualityData<Settings>('settings'),
    enabled: open,
    staleTime: 0,
  })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant='outline' size='sm' />}>
        {t('Configure test prompt')}
      </DialogTrigger>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle>{t('Configure test prompt')}</DialogTitle>
          <DialogDescription>
            {t(
              'The tested model returns the SVG and its four source-based scores in one response.'
            )}
          </DialogDescription>
        </DialogHeader>
        {open && settings.isError && (
          <p role='alert'>{t('Failed to load data')}</p>
        )}
        {open && !settings.isError && settings.data && (
          <QualityForm
            settings={settings.data}
            close={() => {
              void settings.refetch()
              setOpen(false)
            }}
          />
        )}
        {open && !settings.isError && !settings.data && (
          <p>{t('Loading...')}</p>
        )}
      </DialogContent>
    </Dialog>
  )
}

function QualityForm({
  settings,
  close,
}: {
  settings: Settings
  close: () => void
}) {
  const { t } = useTranslation()
  const [cfg, set] = useState<Config>(() => ({
    ...settings.config,
    block_groups: settings.config.block_groups || [],
    groups:
      settings.config.groups ||
      (settings.config.group ? [settings.config.group] : []),
    prompt: settings.config.prompt || settings.default_prompt,
    models: (settings.config.models || []).filter((model) => model.trim()),
  }))
  const abilities = settings.abilities.filter((a) => a.model.trim())
  const groups = [
    ...new Set([...abilities.map((a) => a.group), ...cfg.groups]),
  ].sort()
  const targets = abilities.filter((a) => cfg.groups.includes(a.group))
  const models = [
    ...new Set([...targets.map((a) => a.model), ...cfg.models]),
  ].sort()
  const complete =
    cfg.groups.length > 0 &&
    cfg.models.length > 0 &&
    cfg.models.every((m) => targets.some((a) => a.model === m))
  const draft = cfg.enabled && !complete
  const matched = new Set(
    targets.filter((a) => cfg.models.includes(a.model)).map((a) => a.channel_id)
  ).size
  const save = useMutation({
    mutationFn: async () => {
      const { data } = await api.put('/api/channel/quality/settings', {
        ...cfg,
        group: '',
        enabled: cfg.enabled && complete,
        prompt:
          cfg.prompt.trim() === settings.default_prompt.trim()
            ? ''
            : cfg.prompt,
      })
      if (!data.success) throw new Error(data.message)
    },
    onSuccess: () => {
      toast.success(
        draft ? t('Draft saved. Quality tests are off.') : t('Settings saved')
      )
      close()
    },
    onError: () => toast.error(t('Save failed')),
  })
  return (
    <form
      className='grid min-w-0 gap-4'
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <Label>
        <Switch
          checked={cfg.enabled}
          onCheckedChange={(enabled) => set({ ...cfg, enabled })}
        />
        {t('Enabled')}
      </Label>
      <fieldset className='min-w-0'>
        <legend className='mb-2 text-sm'>{t('Groups')}</legend>
        <div className='flex max-h-32 flex-wrap gap-x-4 gap-y-2 overflow-auto rounded-md border p-2'>
          {groups.map((g) => (
            <Label key={g}>
              <Checkbox
                checked={cfg.groups.includes(g)}
                onCheckedChange={(checked) => {
                  const selected = checked
                    ? [...cfg.groups, g]
                    : cfg.groups.filter((x) => x !== g)
                  set({
                    ...cfg,
                    groups: selected,
                    block_groups: cfg.block_groups.filter((group) =>
                      selected.includes(group)
                    ),
                    models: cfg.models.filter((m) =>
                      abilities.some(
                        (a) => selected.includes(a.group) && a.model === m
                      )
                    ),
                  })
                }}
              />
              {g}
            </Label>
          ))}
        </div>
      </fieldset>
      <fieldset className='min-w-0 space-y-2'>
        <legend className='text-sm font-medium'>
          {t('Groups to block on quality degradation')}
        </legend>
        <p className='text-muted-foreground text-xs'>
          {t(
            'Select the groups where a degraded channel should stop receiving traffic until it passes a retest. Other groups continue routing normally.'
          )}
        </p>
        {cfg.groups.length > 0 && (
          <div className='flex max-h-32 flex-wrap gap-x-4 gap-y-2 overflow-auto rounded-md border p-2'>
            {cfg.groups.map((g) => (
              <Label key={g}>
                <Checkbox
                  checked={cfg.block_groups.includes(g)}
                  onCheckedChange={(checked) =>
                    set({
                      ...cfg,
                      block_groups: checked
                        ? [...cfg.block_groups, g]
                        : cfg.block_groups.filter((group) => group !== g),
                    })
                  }
                />
                {g}
              </Label>
            ))}
          </div>
        )}
      </fieldset>
      <fieldset className='min-w-0'>
        <legend className='mb-2 text-sm'>{t('Models')}</legend>
        <div className='max-h-40 space-y-2 overflow-auto rounded-md border p-2'>
          {models.length === 0 && (
            <p className='text-muted-foreground text-sm'>{t('No data')}</p>
          )}
          {models.map((m) => (
            <Label className='break-all' key={m}>
              <Checkbox
                checked={cfg.models.includes(m)}
                onCheckedChange={(v) =>
                  set({
                    ...cfg,
                    models: v
                      ? [...cfg.models, m]
                      : cfg.models.filter((x) => x !== m),
                  })
                }
              />
              {m}
            </Label>
          ))}
        </div>
      </fieldset>
      <p className='text-muted-foreground text-sm'>
        {t('Eligible channels matched: {{count}}', { count: matched })}
      </p>
      <label className='grid gap-1 text-sm'>
        {t('Test interval (hours)')}
        <Input
          type='number'
          step='any'
          min={1 / 60}
          max={8760}
          required
          value={cfg.hours || ''}
          onChange={(e) => set({ ...cfg, hours: Number(e.target.value) })}
        />
      </label>
      <label className='grid gap-1 text-sm'>
        {t('Prompt')}
        <Textarea
          rows={7}
          maxLength={32000}
          value={cfg.prompt}
          onChange={(e) => set({ ...cfg, prompt: e.target.value })}
        />
      </label>
      {draft && (
        <p role='status' className='text-muted-foreground text-sm'>
          {t(
            'Choose groups and target models to enable testing. You can save a draft.'
          )}
        </p>
      )}
      <div className='bg-background sticky bottom-0 flex justify-between gap-2 border-t py-2'>
        <Button
          tone='warning'
          type='button'
          variant='outline'
          onClick={() => set({ ...cfg, prompt: settings.default_prompt })}
        >
          {t('Restore built-in prompt')}
        </Button>
        <Button type='submit' disabled={save.isPending}>
          {draft ? t('Save draft') : t('Save')}
        </Button>
      </div>
    </form>
  )
}
