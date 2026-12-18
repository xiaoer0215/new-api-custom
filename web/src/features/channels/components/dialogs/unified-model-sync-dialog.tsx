import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, Play, RefreshCw, Eraser } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

import {
  clearUnifiedModelSyncLogs,
  getChannelGroups,
  getUnifiedModelSync,
  runUnifiedModelSync,
  updateUnifiedModelSync,
} from '../../api'
import type { UnifiedModelRule, UnifiedModelSyncConfig } from '../../types'

type Props = { open: boolean; onOpenChange: (open: boolean) => void }
const emptyRule = (): UnifiedModelRule => ({
  id: crypto.randomUUID(),
  rule_name: '',
  model_name: '',
  model_ids: [],
  unified_model_id: '',
  groups: [],
  enabled: true,
})

export function UnifiedModelSyncDialog({ open, onOpenChange }: Props) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const configQuery = useQuery({
    queryKey: ['unified-model-sync'],
    queryFn: getUnifiedModelSync,
    enabled: open,
  })
  const groupsQuery = useQuery({
    queryKey: ['channel-groups'],
    queryFn: getChannelGroups,
    enabled: open,
  })
  const [config, setConfig] = useState<UnifiedModelSyncConfig>({
    enabled: false,
    rules: [],
    logs: [],
  })
  const [selectedRule, setSelectedRule] = useState('')
  const [batchInput, setBatchInput] = useState('')
  const [batchGroup, setBatchGroup] = useState('')
  const [batchName, setBatchName] = useState('')
  const [syncGroup, setSyncGroup] = useState('')
  const [selectedRules, setSelectedRules] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (configQuery.data?.data) setConfig(configQuery.data.data)
  }, [configQuery.data])
  const saveMutation = useMutation({
    mutationFn: updateUnifiedModelSync,
    onSuccess: (res) => {
      if (res.data) setConfig(res.data)
      queryClient.invalidateQueries({ queryKey: ['unified-model-sync'] })
      toast.success(t('Saved'))
    },
  })
  const runMutation = useMutation({
    mutationFn: runUnifiedModelSync,
    onSuccess: (res) => {
      const result = res.data
      if (result) {
        setConfig((prev) => ({
          ...prev,
          logs: [...prev.logs, ...result.logs],
        }))
      }
      toast.success(t('Sync completed'))
      queryClient.invalidateQueries({ queryKey: ['channels'] })
    },
  })
  const clearLogsMutation = useMutation({
    mutationFn: clearUnifiedModelSyncLogs,
    onSuccess: (res) => {
      if (res.data) setConfig(res.data)
      toast.success(t('Clean logs'))
    },
  })
  const updateRule = (id: string, patch: Partial<UnifiedModelRule>) =>
    setConfig((prev) => ({
      ...prev,
      rules: prev.rules.map((rule) =>
        rule.id === id ? { ...rule, ...patch } : rule
      ),
    }))
  const addBatchRules = () => {
    const modelIDs = batchInput
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
    if (!modelIDs.length || !batchGroup) return
    const rule = {
      ...emptyRule(),
      rule_name: batchName.trim(),
      model_ids: modelIDs,
      unified_model_id: modelIDs[0],
      groups: [batchGroup],
    }
    setConfig((prev) => ({ ...prev, rules: [...prev.rules, rule] }))
    setSelectedRule(rule.id)
    setBatchInput('')
    setBatchName('')
    toast.success(t('Rules added'))
  }
  const currentRule = config.rules.find((rule) => rule.id === selectedRule)
  const ruleName = (rule: UnifiedModelRule) =>
    rule.rule_name || rule.groups?.[0] || rule.model_name || t('New rule')
  const modelIDs = (rule: UnifiedModelRule) => {
    if (rule.model_ids?.length) return rule.model_ids
    if (rule.unified_model_id) return [rule.unified_model_id]
    return []
  }
  const formatLog = (log: (typeof config.logs)[number]) => {
    const time = new Date(log.time * 1000).toLocaleString()
    const model = (log as typeof log & { model_id?: string }).model_id
      ? ` | ${(log as typeof log & { model_id?: string }).model_id}`
      : ''
    if (log.action === 'add') {
      return `${time} | ${log.channel} | ${log.rule}${model} | ${t('Upstream added')} → ${t('Local model added')} | ${t('Status')}: ${t('Success')}`
    }
    if (log.action === 'remove') {
      return `${time} | ${log.channel} | ${log.rule}${model} | ${t('Upstream model absent')} → ${t('Local model exists')} → ${t('Local model removed')} | ${t('Status')}: ${t('Success')}`
    }
    if (log.action === 'keep') {
      return `${time} | ${log.channel} | ${log.rule}${model} | ${t('Upstream exists')} → ${t('Local model exists')} | ${t('No update')}`
    }
    if (log.action === 'skip') {
      if (log.message === 'model_offline_list') {
        return `${time} | ${log.channel} | ${log.rule}${model} | ${t('Skipped: model is on the offlining list')}`
      }
      return `${time} | ${log.channel} | ${log.rule}${model} | ${t('Upstream model absent')} → ${t('Local model absent')} → ${t('No local change')}`
    }
    return `${time} | ${log.channel} | ${log.rule}${model} | ${t('Status')}: ${t('Failed')}${log.message ? ` | ${log.message}` : ''}`
  }
  const toggleRuleSelection = (id: string) =>
    setSelectedRules((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const toggleAllRules = () =>
    setSelectedRules((previous) =>
      previous.size === config.rules.length
        ? new Set()
        : new Set(config.rules.map((rule) => rule.id))
    )
  const updateSelectedRules = (patch: Partial<UnifiedModelRule>) =>
    setConfig((previous) => ({
      ...previous,
      rules: previous.rules.map((rule) =>
        selectedRules.has(rule.id) ? { ...rule, ...patch } : rule
      ),
    }))
  const deleteSelectedRules = () => {
    if (selectedRules.size === 0) return
    setConfig((previous) => ({
      ...previous,
      rules: previous.rules.filter((rule) => !selectedRules.has(rule.id)),
    }))
    if (selectedRules.has(selectedRule)) setSelectedRule('')
    setSelectedRules(new Set())
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('Unified Model Sync')}
      contentClassName='sm:max-w-3xl'
      contentHeight='auto'
      bodyClassName='space-y-4'
      footer={
        <>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            {t('Close')}
          </Button>
          <Button
            onClick={() => saveMutation.mutate(config)}
            disabled={saveMutation.isPending}
          >
            {t('Save')}
          </Button>
        </>
      }
    >
      <div className='flex items-center justify-between rounded-md border p-3'>
        <div>
          <Label>{t('Enable unified model sync')}</Label>
          <p className='text-muted-foreground text-xs'>
            {t(
              'Check selected channels and synchronize only the configured model rules.'
            )}
          </p>
        </div>
        <Switch
          checked={config.enabled}
          onCheckedChange={(enabled) =>
            setConfig((prev) => ({ ...prev, enabled }))
          }
        />
      </div>
      <div className='rounded-md border p-3'>
        <Label>{t('Batch add models')}</Label>
        <p className='text-muted-foreground mt-1 text-xs'>
          {t('Enter multiple upstream model IDs separated by commas.')}
        </p>
        <div className='mt-2 grid gap-2 sm:grid-cols-[1fr_180px_180px_auto]'>
          <Input
            value={batchName}
            onChange={(e) => setBatchName(e.target.value)}
            placeholder={`${t('Name')} (${t('Optional')})`}
          />
          <Select
            value={batchGroup}
            onValueChange={(value) => setBatchGroup(value ?? '')}
          >
            <SelectTrigger>
              <SelectValue placeholder={t('Bind group')} />
            </SelectTrigger>
            <SelectContent>
              {(groupsQuery.data?.data ?? [])
                .filter((group) => group !== '__unassigned__')
                .map((group) => (
                  <SelectItem key={group} value={group}>
                    {group}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Input
            value={batchInput}
            onChange={(e) => setBatchInput(e.target.value)}
            placeholder='gpt-5.5, gpt-5.6'
          />
          <Button
            onClick={addBatchRules}
            disabled={!batchInput.trim() || !batchGroup}
          >
            <Plus />
            {t('Add all')}
          </Button>
        </div>
      </div>
      <div className='grid gap-4 md:grid-cols-[220px_1fr]'>
        <div className='space-y-2'>
          <div className='flex items-center justify-between'>
            <Label>{t('Model rules')}</Label>
            <div className='flex gap-1'>
              <Button
                size='icon-sm'
                variant='ghost'
                onClick={toggleAllRules}
                title={t('Select all')}
              >
                <Checkbox
                  checked={
                    config.rules.length > 0 &&
                    selectedRules.size === config.rules.length
                  }
                />
              </Button>
              <Button
                size='icon-sm'
                variant='outline'
                onClick={() => {
                  const rule = emptyRule()
                  setConfig((prev) => ({
                    ...prev,
                    rules: [...prev.rules, rule],
                  }))
                  setSelectedRule(rule.id)
                }}
              >
                <Plus />
              </Button>
            </div>
          </div>
          <div className='max-h-52 space-y-1 overflow-auto'>
            {config.rules.map((rule) => (
              <div key={rule.id} className='flex items-center gap-1'>
                <Checkbox
                  checked={selectedRules.has(rule.id)}
                  onCheckedChange={() => toggleRuleSelection(rule.id)}
                />
                <Button
                  variant={selectedRule === rule.id ? 'secondary' : 'ghost'}
                  className='min-w-0 flex-1 justify-start truncate text-left'
                  onClick={() => setSelectedRule(rule.id)}
                >
                  <span className='truncate'>
                    {rule.groups?.join(', ') || ruleName(rule)}
                  </span>
                </Button>
              </div>
            ))}
          </div>
          {selectedRules.size > 0 && (
            <div className='space-y-2 rounded-md border p-2'>
              <div className='text-muted-foreground text-xs'>
                {t('Selected')}: {selectedRules.size}
              </div>
              <div className='flex flex-wrap gap-2'>
                <Button
                  tone='success'
                  size='sm'
                  variant='outline'
                  onClick={() => updateSelectedRules({ enabled: true })}
                >
                  {t('Enable')}
                </Button>
                <Button
                  tone='warning'
                  size='sm'
                  variant='outline'
                  onClick={() => updateSelectedRules({ enabled: false })}
                >
                  {t('Disable')}
                </Button>
                <Button
                  size='sm'
                  variant='destructive'
                  onClick={deleteSelectedRules}
                >
                  <Trash2 />
                  {t('Delete selected')}
                </Button>
              </div>
            </div>
          )}
        </div>
        {currentRule ? (
          <div className='space-y-3 rounded-md border p-3'>
            <div className='grid gap-3 sm:grid-cols-2'>
              <div>
                <Label>{t('Name')}</Label>
                <Input
                  value={currentRule.rule_name ?? ''}
                  onChange={(e) =>
                    updateRule(currentRule.id, { rule_name: e.target.value })
                  }
                  placeholder={currentRule.groups?.[0] || t('Name')}
                />
                <p className='text-muted-foreground mt-1 text-xs'>
                  {t('If empty, the bound group name is used.')}
                </p>
              </div>
              <div>
                <Label>{t('Bind group')}</Label>
                <Select
                  value={currentRule.groups?.[0] ?? ''}
                  onValueChange={(value) =>
                    updateRule(currentRule.id, { groups: value ? [value] : [] })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('Bind group')} />
                  </SelectTrigger>
                  <SelectContent>
                    {(groupsQuery.data?.data ?? [])
                      .filter((group) => group !== '__unassigned__')
                      .map((group) => (
                        <SelectItem key={group} value={group}>
                          {group}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>{t('Models')}</Label>
              <Input
                value={modelIDs(currentRule).join(', ')}
                onChange={(e) => {
                  const ids = e.target.value
                    .split(',')
                    .map((id) => id.trim())
                    .filter(Boolean)
                  updateRule(currentRule.id, {
                    model_ids: ids,
                    unified_model_id: ids[0] ?? '',
                  })
                }}
                placeholder='gpt-5.5, gpt-5.6'
              />
            </div>
            <div className='flex justify-between'>
              <div className='flex items-center gap-2'>
                <Switch
                  checked={currentRule.enabled}
                  onCheckedChange={(enabled) =>
                    updateRule(currentRule.id, { enabled })
                  }
                />
                <Label>{t('Enabled')}</Label>
              </div>
              <Button
                variant='destructive'
                size='sm'
                onClick={() => {
                  setConfig((prev) => ({
                    ...prev,
                    rules: prev.rules.filter(
                      (rule) => rule.id !== currentRule.id
                    ),
                  }))
                  setSelectedRule('')
                }}
              >
                <Trash2 />
                {t('Delete')}
              </Button>
            </div>
          </div>
        ) : (
          <div className='text-muted-foreground flex min-h-40 items-center justify-center rounded-md border text-sm'>
            {t('Add a rule to begin')}
          </div>
        )}
      </div>
      <div className='flex flex-wrap justify-end gap-2'>
        <Select
          value={syncGroup}
          onValueChange={(value) => setSyncGroup(value ?? '')}
        >
          <SelectTrigger className='w-44'>
            <SelectValue placeholder={t('Sync group')} />
          </SelectTrigger>
          <SelectContent>
            {(groupsQuery.data?.data ?? [])
              .filter((group) => group !== '__unassigned__')
              .map((group) => (
                <SelectItem key={group} value={group}>
                  {group}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <Button
          tone='info'
          variant='outline'
          onClick={() =>
            runMutation.mutate({
              rule_ids: selectedRule ? [selectedRule] : [],
              groups: syncGroup ? [syncGroup] : (currentRule?.groups ?? []),
            })
          }
          disabled={!config.enabled || !selectedRule || runMutation.isPending}
        >
          <Play />
          {t('Sync current rule')}
        </Button>
        <Button
          variant='info'
          onClick={() => runMutation.mutate({ all: true })}
          disabled={!config.enabled || runMutation.isPending}
        >
          <Play />
          {runMutation.isPending ? t('Syncing...') : t('Sync all rules')}
        </Button>
      </div>
      <div>
        <div className='mb-2 flex items-center justify-between'>
          <Label>{t('Sync logs')}</Label>
          <div className='flex gap-1'>
            <Button
              size='sm'
              variant='ghost'
              onClick={() => configQuery.refetch()}
            >
              <RefreshCw />
              {t('Refresh')}
            </Button>
            <Button
              tone='danger'
              size='sm'
              variant='ghost'
              onClick={() => clearLogsMutation.mutate()}
              disabled={!config.logs.length || clearLogsMutation.isPending}
            >
              <Eraser />
              {t('Clean logs')}
            </Button>
          </div>
        </div>
        <Textarea
          readOnly
          value={config.logs.slice(-30).reverse().map(formatLog).join('\n')}
          className='h-32 font-mono text-xs'
        />
      </div>
    </Dialog>
  )
}
