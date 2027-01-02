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
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export type EmailTemplateLanguage = 'en' | 'zh-CN' | 'zh-TW'

export type EmailTemplate = {
  event: string
  language: EmailTemplateLanguage
  subject: string
  html: string
}

export type EmailTemplateSnapshot = {
  revision: number
  templates: EmailTemplate[]
  defaults: EmailTemplate[]
  inherited?: Record<string, string[]>
}

type Response<T> = { success: boolean; message?: string; data: T }

const base = '/api/option/email-templates'

export async function getEmailTemplates() {
  const result = await api.get<Response<EmailTemplateSnapshot>>(base, {
    skipErrorHandler: true,
  })
  return requireServerSuccess(result.data).data
}

export async function updateEmailTemplates(config: {
  revision: number
  templates: EmailTemplate[]
}) {
  const result = await api.put<Response<EmailTemplateSnapshot>>(base, config)
  return requireServerSuccess(result.data).data
}

export type EmailTemplateDraft = Pick<
  EmailTemplate,
  'event' | 'language' | 'subject' | 'html'
>

export async function previewEmailTemplate(draft: EmailTemplateDraft) {
  const result = await api.post<Response<{ subject: string; html: string }>>(
    `${base}/preview`,
    draft,
    { skipErrorHandler: true }
  )
  return requireServerSuccess(result.data).data
}

export async function testEmailTemplate(
  draft: EmailTemplateDraft & { email: string }
) {
  const result = await api.post<Response<null>>(`${base}/test`, draft, {
    skipErrorHandler: true,
    singleUseAuthorization: true,
  })
  requireServerSuccess(result.data)
}
