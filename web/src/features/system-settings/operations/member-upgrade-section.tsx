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
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

import {
  SettingsControlGroup,
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useResetForm } from '../hooks/use-reset-form'
import { useUpdateOption } from '../hooks/use-update-option'

const defaultFaq = [
  {
    question: 'What happens when my PRO plan expires?',
    answer:
      'Your account returns to the standard user state. Historical data and account settings remain unchanged.',
  },
  {
    question: 'Can I change plans before the current plan expires?',
    answer:
      'A new plan can be purchased after the current plan expires, subject to the plan rules configured by the administrator.',
  },
  {
    question: 'Can a PRO purchase be refunded?',
    answer:
      'Subscription purchases are non-refundable after activation. Please review the plan details before confirming payment.',
  },
]

const defaultBenefits = [
  {
    title: 'PRO identity display',
    description: 'Show a premium PRO badge on personal and related pages.',
  },
  {
    title: 'Preferential usage rates',
    description:
      'Use lower base pricing configured for PRO plans after upgrade.',
  },
  {
    title: 'Daily check-in rewards',
    description: 'Daily check-ins can provide extra quota rewards.',
  },
  {
    title: 'Priority experience',
    description: 'PRO users can access selected new capabilities earlier.',
  },
  {
    title: 'Membership data panel',
    description: 'View membership status, usage statistics, and analytics.',
  },
  {
    title: 'Priority technical support',
    description: 'PRO users receive faster issue response and support.',
  },
]

type BenefitEditorItem = {
  id: string
  title: string
  description: string
}

type FaqEditorItem = {
  id: string
  question: string
  answer: string
}

let editorSequence = 0

function createEditorId(prefix: string) {
  editorSequence += 1
  return `${prefix}-${editorSequence}`
}

function parseEditorItems<T>(value: string, fallback: T[]): T[] {
  try {
    const parsed = JSON.parse(value) as unknown
    return Array.isArray(parsed) ? (parsed as T[]) : fallback
  } catch {
    return fallback
  }
}

function BenefitEditor({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const [items, setItems] = useState<BenefitEditorItem[]>(() =>
    parseEditorItems(value, defaultBenefits).map((item) => ({
      ...item,
      id: createEditorId('benefit'),
    }))
  )

  useEffect(() => {
    setItems((previous) =>
      parseEditorItems(value, defaultBenefits).map((item, index) => ({
        ...item,
        id: previous[index]?.id || createEditorId('benefit'),
      }))
    )
  }, [value])

  const updateItems = (next: BenefitEditorItem[]) => {
    setItems(next)
    onChange(
      JSON.stringify(
        next.map(({ id: _id, ...item }) => item),
        null,
        2
      )
    )
  }

  return (
    <div className='space-y-3'>
      {items.map((item, index) => (
        <div key={item.id} className='rounded-lg border p-3'>
          <div className='mb-3 flex items-center justify-between gap-3'>
            <span className='text-muted-foreground text-xs font-medium'>
              {t('Benefit')} {index + 1}
            </span>
            <button
              type='button'
              className='text-muted-foreground hover:text-destructive inline-flex size-7 items-center justify-center rounded-md'
              title={t('Delete benefit')}
              onClick={() => updateItems(items.filter((_, i) => i !== index))}
            >
              <Trash2 className='size-4' />
            </button>
          </div>
          <div className='grid gap-3 lg:grid-cols-2'>
            <Input
              value={item.title}
              placeholder={t('Benefit title')}
              onChange={(event) => {
                const next = [...items]
                next[index] = { ...item, title: event.target.value }
                updateItems(next)
              }}
            />
            <Textarea
              value={item.description}
              className='min-h-10'
              placeholder={t('Benefit description')}
              onChange={(event) => {
                const next = [...items]
                next[index] = { ...item, description: event.target.value }
                updateItems(next)
              }}
            />
          </div>
        </div>
      ))}
      <button
        type='button'
        className='text-primary inline-flex items-center gap-1 text-sm font-medium'
        onClick={() =>
          updateItems([
            ...items,
            { id: createEditorId('benefit'), title: '', description: '' },
          ])
        }
      >
        <Plus className='size-4' />
        {t('Add benefit')}
      </button>
    </div>
  )
}

function FaqEditor({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const [items, setItems] = useState<FaqEditorItem[]>(() =>
    parseEditorItems(value, defaultFaq).map((item) => ({
      ...item,
      id: createEditorId('faq'),
    }))
  )

  useEffect(() => {
    setItems((previous) =>
      parseEditorItems(value, defaultFaq).map((item, index) => ({
        ...item,
        id: previous[index]?.id || createEditorId('faq'),
      }))
    )
  }, [value])

  const updateItems = (next: FaqEditorItem[]) => {
    setItems(next)
    onChange(
      JSON.stringify(
        next.map(({ id: _id, ...item }) => item),
        null,
        2
      )
    )
  }

  return (
    <div className='space-y-3'>
      {items.map((item, index) => (
        <div key={item.id} className='rounded-lg border p-3'>
          <div className='mb-3 flex items-center justify-between gap-3'>
            <span className='text-muted-foreground text-xs font-medium'>
              {t('FAQ')} {index + 1}
            </span>
            <button
              type='button'
              className='text-muted-foreground hover:text-destructive inline-flex size-7 items-center justify-center rounded-md'
              title={t('Delete FAQ')}
              onClick={() => updateItems(items.filter((_, i) => i !== index))}
            >
              <Trash2 className='size-4' />
            </button>
          </div>
          <div className='space-y-3'>
            <Input
              value={item.question}
              placeholder={t('FAQ question')}
              onChange={(event) => {
                const next = [...items]
                next[index] = { ...item, question: event.target.value }
                updateItems(next)
              }}
            />
            <Textarea
              value={item.answer}
              className='min-h-20'
              placeholder={t('FAQ answer')}
              onChange={(event) => {
                const next = [...items]
                next[index] = { ...item, answer: event.target.value }
                updateItems(next)
              }}
            />
          </div>
        </div>
      ))}
      <button
        type='button'
        className='text-primary inline-flex items-center gap-1 text-sm font-medium'
        onClick={() =>
          updateItems([
            ...items,
            { id: createEditorId('faq'), question: '', answer: '' },
          ])
        }
      >
        <Plus className='size-4' />
        {t('Add FAQ')}
      </button>
    </div>
  )
}

function validateFaqJson(value: string) {
  if (!value.trim()) return true
  try {
    const parsed = JSON.parse(value) as unknown
    if (!Array.isArray(parsed)) return false
    return parsed.every((item) => {
      const entry = item as { question?: unknown; answer?: unknown }
      return (
        typeof entry.question === 'string' &&
        entry.question.trim().length > 0 &&
        typeof entry.answer === 'string' &&
        entry.answer.trim().length > 0
      )
    })
  } catch {
    return false
  }
}

function validateBenefitsJson(value: string) {
  if (!value.trim()) return true
  try {
    const parsed = JSON.parse(value) as unknown
    if (!Array.isArray(parsed)) return false
    return parsed.every((item) => {
      const entry = item as { title?: unknown; description?: unknown }
      return (
        typeof entry.title === 'string' &&
        entry.title.trim().length > 0 &&
        typeof entry.description === 'string' &&
        entry.description.trim().length > 0
      )
    })
  } catch {
    return false
  }
}

const memberUpgradeSchema = z.object({
  MemberUpgradeEnabled: z.boolean(),
  MemberUpgradeAdminOnly: z.boolean(),
  MemberUpgradeFAQ: z
    .string()
    .refine(validateFaqJson, 'FAQ must be a JSON array.'),
  MemberUpgradeFAQZh: z
    .string()
    .refine(validateFaqJson, 'FAQ must be a JSON array.'),
  MemberUpgradeFAQZhTW: z
    .string()
    .refine(validateFaqJson, 'FAQ must be a JSON array.'),
  MemberUpgradeFAQEn: z
    .string()
    .refine(validateFaqJson, 'FAQ must be a JSON array.'),
  MemberUpgradeBenefitsZh: z
    .string()
    .refine(validateBenefitsJson, 'Benefits must be a JSON array.'),
  MemberUpgradeBenefitsZhTW: z
    .string()
    .refine(validateBenefitsJson, 'Benefits must be a JSON array.'),
  MemberUpgradeBenefitsEn: z
    .string()
    .refine(validateBenefitsJson, 'Benefits must be a JSON array.'),
  MemberBalanceConversionEnabled: z.boolean(),
  MemberBalanceConversionTitle: z.string(),
  MemberBalanceConversionContent: z.string(),
  MemberBalanceConversionTitleZh: z.string(),
  MemberBalanceConversionContentZh: z.string(),
  MemberBalanceConversionTitleZhTW: z.string(),
  MemberBalanceConversionContentZhTW: z.string(),
  MemberBalanceConversionTitleEn: z.string(),
  MemberBalanceConversionContentEn: z.string(),
})

type MemberUpgradeFormValues = z.infer<typeof memberUpgradeSchema>

type MemberUpgradeSettingsSectionProps = {
  defaultValues: MemberUpgradeFormValues
}

function normalizeFaqText(value: string) {
  const text = value.trim()
  if (!text) return ''
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

function normalizeBenefitsText(value: string) {
  return normalizeFaqText(value)
}

function normalizeProText(value: string) {
  return value.replaceAll(/\bSVIP\b/gi, 'PRO')
}

export function MemberUpgradeSettingsSection({
  defaultValues,
}: MemberUpgradeSettingsSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const getLocaleLabel = (locale: 'Zh' | 'ZhTW' | 'En') => {
    if (locale === 'Zh') return t('Simplified Chinese')
    if (locale === 'ZhTW') return t('Traditional Chinese')
    return t('English')
  }

  const normalizedDefaults: MemberUpgradeFormValues = {
    ...defaultValues,
    MemberUpgradeFAQ: normalizeProText(
      normalizeFaqText(defaultValues.MemberUpgradeFAQ)
    ),
    MemberUpgradeFAQZh: normalizeProText(
      normalizeFaqText(defaultValues.MemberUpgradeFAQZh)
    ),
    MemberUpgradeFAQZhTW: normalizeProText(
      normalizeFaqText(defaultValues.MemberUpgradeFAQZhTW)
    ),
    MemberUpgradeFAQEn: normalizeProText(
      normalizeFaqText(defaultValues.MemberUpgradeFAQEn)
    ),
    MemberUpgradeBenefitsZh: normalizeProText(
      normalizeBenefitsText(defaultValues.MemberUpgradeBenefitsZh)
    ),
    MemberUpgradeBenefitsZhTW: normalizeProText(
      normalizeBenefitsText(defaultValues.MemberUpgradeBenefitsZhTW)
    ),
    MemberUpgradeBenefitsEn: normalizeProText(
      normalizeBenefitsText(defaultValues.MemberUpgradeBenefitsEn)
    ),
    MemberBalanceConversionTitle: normalizeProText(
      defaultValues.MemberBalanceConversionTitle
    ),
    MemberBalanceConversionContent: normalizeProText(
      defaultValues.MemberBalanceConversionContent
    ),
    MemberBalanceConversionTitleZh: normalizeProText(
      defaultValues.MemberBalanceConversionTitleZh
    ),
    MemberBalanceConversionContentZh: normalizeProText(
      defaultValues.MemberBalanceConversionContentZh
    ),
    MemberBalanceConversionTitleZhTW: normalizeProText(
      defaultValues.MemberBalanceConversionTitleZhTW
    ),
    MemberBalanceConversionContentZhTW: normalizeProText(
      defaultValues.MemberBalanceConversionContentZhTW
    ),
    MemberBalanceConversionTitleEn: normalizeProText(
      defaultValues.MemberBalanceConversionTitleEn
    ),
    MemberBalanceConversionContentEn: normalizeProText(
      defaultValues.MemberBalanceConversionContentEn
    ),
  }

  const form = useForm<MemberUpgradeFormValues>({
    resolver: zodResolver(memberUpgradeSchema),
    defaultValues: normalizedDefaults,
  })

  useResetForm(form, normalizedDefaults)

  const onSubmit = async (data: MemberUpgradeFormValues) => {
    const normalizedData = {
      ...data,
      MemberUpgradeFAQ: normalizeProText(
        normalizeFaqText(data.MemberUpgradeFAQZh)
      ),
      MemberUpgradeFAQZh: normalizeProText(
        normalizeFaqText(data.MemberUpgradeFAQZh)
      ),
      MemberUpgradeFAQZhTW: normalizeProText(
        normalizeFaqText(data.MemberUpgradeFAQZh)
      ),
      MemberUpgradeFAQEn: normalizeProText(
        normalizeFaqText(data.MemberUpgradeFAQEn)
      ),
      MemberUpgradeBenefitsZh: normalizeProText(
        normalizeBenefitsText(data.MemberUpgradeBenefitsZh)
      ),
      MemberUpgradeBenefitsZhTW: normalizeProText(
        normalizeBenefitsText(data.MemberUpgradeBenefitsZh)
      ),
      MemberUpgradeBenefitsEn: normalizeProText(
        normalizeBenefitsText(data.MemberUpgradeBenefitsEn)
      ),
      MemberBalanceConversionTitle: normalizeProText(
        data.MemberBalanceConversionTitle
      ),
      MemberBalanceConversionContent: normalizeProText(
        data.MemberBalanceConversionContent
      ),
      MemberBalanceConversionTitleZh: normalizeProText(
        data.MemberBalanceConversionTitleZh
      ),
      MemberBalanceConversionContentZh: normalizeProText(
        data.MemberBalanceConversionContentZh
      ),
      MemberBalanceConversionTitleZhTW: normalizeProText(
        data.MemberBalanceConversionTitleZhTW
      ),
      MemberBalanceConversionContentZhTW: normalizeProText(
        data.MemberBalanceConversionContentZhTW
      ),
      MemberBalanceConversionTitleEn: normalizeProText(
        data.MemberBalanceConversionTitleEn
      ),
      MemberBalanceConversionContentEn: normalizeProText(
        data.MemberBalanceConversionContentEn
      ),
    }

    const updates = Object.entries(normalizedData).filter(([key, value]) => {
      const current = normalizedDefaults[key as keyof MemberUpgradeFormValues]
      return value !== current
    })

    for (const [key, value] of updates) {
      await updateOption.mutateAsync({ key, value })
    }
  }

  return (
    <SettingsSection title={t('PRO Upgrade')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />

          <FormField
            control={form.control}
            name='MemberUpgradeEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Enable PRO upgrade entry')}</FormLabel>
                  <FormDescription>
                    {t(
                      'Show the PRO upgrade page in the sidebar and allow users to open it.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <FormField
            control={form.control}
            name='MemberUpgradeAdminOnly'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Admin only mode')}</FormLabel>
                  <FormDescription>
                    {t(
                      'Only administrators can see and access the PRO upgrade page.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <SettingsControlGroup className='space-y-4'>
            <div>
              <h4 className='text-sm font-medium'>
                {t('PRO benefits configuration')}
              </h4>
              <p className='text-muted-foreground text-xs'>
                {t(
                  'Configure localized PRO benefits. Other languages use English.'
                )}
              </p>
            </div>

            {(['Zh', 'En'] as const).map((locale) => (
              <FormField
                key={locale}
                control={form.control}
                name={`MemberUpgradeBenefits${locale}`}
                render={({ field }) => (
                  <div className='space-y-2'>
                    <FormLabel>
                      {locale === 'Zh'
                        ? t('Simplified + Traditional Chinese')
                        : getLocaleLabel(locale)}
                    </FormLabel>
                    <BenefitEditor
                      value={field.value}
                      onChange={field.onChange}
                    />
                    <FormMessage />
                  </div>
                )}
              />
            ))}
          </SettingsControlGroup>

          <SettingsControlGroup className='space-y-4'>
            <div>
              <h4 className='text-sm font-medium'>{t('FAQ configuration')}</h4>
              <p className='text-muted-foreground text-xs'>
                {t('Configure shared Chinese and English FAQ content.')}
              </p>
            </div>

            {(['Zh', 'En'] as const).map((locale) => (
              <FormField
                key={locale}
                control={form.control}
                name={`MemberUpgradeFAQ${locale}`}
                render={({ field }) => (
                  <div className='space-y-2'>
                    <FormLabel>
                      {locale === 'Zh'
                        ? t('Simplified + Traditional Chinese')
                        : getLocaleLabel(locale)}
                    </FormLabel>
                    <FaqEditor value={field.value} onChange={field.onChange} />
                    <FormMessage />
                  </div>
                )}
              />
            ))}
          </SettingsControlGroup>

          <FormField
            control={form.control}
            name='MemberBalanceConversionEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>
                    {t('Enable balance conversion display')}
                  </FormLabel>
                  <FormDescription>
                    {t(
                      'Show the configured balance conversion note on the PRO page.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <SettingsControlGroup className='space-y-4'>
            <div>
              <h4 className='text-sm font-medium'>
                {t('Balance conversion configuration')}
              </h4>
              <p className='text-muted-foreground text-xs'>
                {t(
                  'Configure the balance conversion title and content for each supported language.'
                )}
              </p>
            </div>
            {(['Zh', 'ZhTW', 'En'] as const).map((locale) => (
              <div key={locale} className='grid gap-4 lg:grid-cols-2'>
                <FormField
                  control={form.control}
                  name={`MemberBalanceConversionTitle${locale}`}
                  render={({ field }) => (
                    <div className='space-y-2'>
                      <FormLabel>
                        {getLocaleLabel(locale)} {t('Balance conversion title')}
                      </FormLabel>
                      <Input
                        {...field}
                        placeholder={t('Balance conversion note')}
                      />
                      <FormMessage />
                    </div>
                  )}
                />
                <FormField
                  control={form.control}
                  name={`MemberBalanceConversionContent${locale}`}
                  render={({ field }) => (
                    <div className='space-y-2'>
                      <FormLabel>
                        {getLocaleLabel(locale)}{' '}
                        {t('Balance conversion content')}
                      </FormLabel>
                      <Textarea
                        {...field}
                        className='min-h-24'
                        placeholder={t(
                          'Explain how balances or rates are displayed after upgrading.'
                        )}
                      />
                      <FormMessage />
                    </div>
                  )}
                />
              </div>
            ))}
          </SettingsControlGroup>

          <div className='hidden'>
            <FormField
              control={form.control}
              name='MemberBalanceConversionTitle'
              render={({ field }) => (
                <div className='space-y-2'>
                  <FormLabel>{t('Balance conversion title')}</FormLabel>
                  <Input
                    {...field}
                    placeholder={t('Balance conversion note')}
                  />
                  <FormMessage />
                </div>
              )}
            />

            <FormField
              control={form.control}
              name='MemberBalanceConversionContent'
              render={({ field }) => (
                <div className='space-y-2 lg:col-span-2'>
                  <FormLabel>{t('Balance conversion content')}</FormLabel>
                  <Textarea
                    {...field}
                    className='min-h-28'
                    placeholder={t(
                      'Explain how balances or rates are displayed after upgrading.'
                    )}
                  />
                  <FormMessage />
                </div>
              )}
            />
          </div>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
