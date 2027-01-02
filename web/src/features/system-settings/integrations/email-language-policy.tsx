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
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { api } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

export type EmailTemplateLanguage = 'zh-CN' | 'zh-TW' | 'en'

export type EmailLanguagePolicy = {
  revision: number
  simplified_chinese: EmailTemplateLanguage
  traditional_chinese: EmailTemplateLanguage
  english_and_other: EmailTemplateLanguage
}

type Response<T> = { success: boolean; message?: string; data: T }

const queryKey = ['email-language-policy']
const endpoint = '/api/option/email-language-policy'
const defaultPolicy: EmailLanguagePolicy = {
  revision: 0,
  simplified_chinese: 'zh-CN',
  traditional_chinese: 'zh-TW',
  english_and_other: 'en',
}

const languages: Array<{ value: EmailTemplateLanguage; label: string }> = [
  { value: 'zh-CN', label: 'Simplified Chinese' },
  { value: 'zh-TW', label: 'Traditional Chinese' },
  { value: 'en', label: 'English' },
]

async function getEmailLanguagePolicy(): Promise<EmailLanguagePolicy> {
  const result = await api.get<Response<EmailLanguagePolicy>>(endpoint, {
    skipErrorHandler: true,
  })
  return requireServerSuccess(result.data).data
}

async function saveEmailLanguagePolicy(
  policy: EmailLanguagePolicy
): Promise<EmailLanguagePolicy> {
  const result = await api.put<Response<EmailLanguagePolicy>>(endpoint, policy)
  return requireServerSuccess(result.data).data
}

export function EmailLanguagePolicyPanel() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const query = useQuery({
    queryKey,
    queryFn: getEmailLanguagePolicy,
    retry: false,
  })
  const [draft, setDraft] = useState<EmailLanguagePolicy | null>(null)
  const currentDraft = draft ?? query.data ?? defaultPolicy
  const mutation = useMutation({
    mutationFn: saveEmailLanguagePolicy,
    onSuccess: (saved) => {
      setDraft(saved)
      client.setQueryData(queryKey, saved)
    },
    onError: (error) => handleServerError(error),
  })

  const isDirty = useMemo(
    () =>
      !!query.data &&
      (currentDraft.simplified_chinese !== query.data.simplified_chinese ||
        currentDraft.traditional_chinese !== query.data.traditional_chinese ||
        currentDraft.english_and_other !== query.data.english_and_other),
    [currentDraft, query.data]
  )

  const update = (
    key: keyof Omit<EmailLanguagePolicy, 'revision'>,
    value: string | null
  ) => {
    if (value === 'zh-CN' || value === 'zh-TW' || value === 'en') {
      setDraft((current) => ({
        ...(current ?? query.data ?? defaultPolicy),
        [key]: value,
      }))
    }
  }

  if (query.isPending) {
    return (
      <Card size='sm' className='min-w-0'>
        <CardHeader>
          <CardTitle>{t('Email recipient language')}</CardTitle>
        </CardHeader>
        <CardContent>
          <p role='status' className='text-muted-foreground text-sm'>
            {t('Loading email language settings...')}
          </p>
        </CardContent>
      </Card>
    )
  }

  if (query.isError) {
    return (
      <Card size='sm' className='min-w-0'>
        <CardHeader>
          <CardTitle>{t('Email recipient language')}</CardTitle>
        </CardHeader>
        <CardContent>
          <p role='alert' className='text-destructive text-sm'>
            {t('Failed to load email language settings.')}
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card size='sm' className='min-w-0'>
      <CardHeader>
        <CardTitle>{t('Email recipient language')}</CardTitle>
        <CardDescription>
          {t(
            'Choose which template language is used for each recipient language group. These rules apply to automatic system emails.'
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className='min-w-0 space-y-4'>
        <>
          <div className='grid min-w-0 gap-3 md:grid-cols-3'>
            {(
              [
                ['simplified_chinese', 'Recipients using Simplified Chinese'],
                ['traditional_chinese', 'Recipients using Traditional Chinese'],
                [
                  'english_and_other',
                  'Recipients using English or other languages',
                ],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className='min-w-0 space-y-1.5'>
                <label
                  htmlFor={`email-language-${key}`}
                  className='text-sm leading-5 font-medium'
                >
                  {t(label)}
                </label>
                <Select
                  value={currentDraft[key]}
                  items={languages.map((language) => ({
                    value: language.value,
                    label: t(language.label),
                  }))}
                  onValueChange={(value) => update(key, value)}
                  disabled={mutation.isPending}
                >
                  <SelectTrigger
                    id={`email-language-${key}`}
                    className='w-full min-w-0'
                  >
                    <SelectValue className='min-w-0 truncate'>
                      {t(
                        languages.find(
                          (language) => language.value === currentDraft[key]
                        )?.label ?? 'English'
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {languages.map((language) => (
                      <SelectItem key={language.value} value={language.value}>
                        {t(language.label)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <p className='text-muted-foreground min-w-0 flex-1 text-xs leading-relaxed'>
              {t(
                'For example, you can send Simplified and Traditional Chinese users the same Simplified Chinese email, or send English and other users Chinese emails.'
              )}
            </p>
            <Button
              type='button'
              disabled={!isDirty || mutation.isPending}
              onClick={() =>
                query.data &&
                mutation.mutate({
                  ...currentDraft,
                  revision: query.data.revision,
                })
              }
            >
              {mutation.isPending ? t('Saving...') : t('Save changes')}
            </Button>
          </div>
        </>
      </CardContent>
    </Card>
  )
}
