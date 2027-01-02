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
import type { TFunction } from 'i18next'
import { ChevronDown, Copy, Files, WandSparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'

import type { EmailTemplate } from './email-template-api'
import {
  buildEmailTemplateBlocks,
  emailTemplateVariables,
  isValidEmailTemplateDraft,
} from './email-template-import'

type EventItem = { value: string; label: string }

type EmailTemplateCopyProps = {
  active: EmailTemplate
  templates: EmailTemplate[]
  defaults: EmailTemplate[]
  events: EventItem[]
  disabled: boolean
  valid: boolean
}

// Only include metadata in the prompt, never the site's saved subjects or draft HTML.
function buildEmailDesignPrompt(
  t: TFunction,
  events: EventItem[],
  templates: EmailTemplate[]
) {
  const rows = events.map(({ value, label }) => {
    const languages = templates
      .filter((item) => item.event === value)
      .map((item) => item.language)
    const fields = emailTemplateVariables[value].map((name) => `{{.${name}}}`)
    return `${value} · ${label} [${languages.join(', ')}]\n${fields.join(' ')}`
  })
  const total = templates.length
  const example =
    templates.find(
      (item) => item.event === 'verification' && item.language === 'zh-CN'
    ) ?? templates[0]
  const auditExample = example.event === 'security_audit'
  const variables = emailTemplateVariables[example.event].filter(
    (name) => name !== 'LogoURL'
  )
  const sample = buildEmailTemplateBlocks([
    {
      event: example.event,
      language: example.language,
      subject: auditExample ? '{{.Title}}' : '{{.SystemName}}',
      html: auditExample
        ? '{{.Content}}'
        : `<p>${variables.map((name) => `{{.${name}}}`).join(' ')}</p>`,
    },
  ])
  return [
    t(
      'Design {{total}} importable new-api emails for {{events}} events. Write one complete template in each listed language per event. Use only the exact IDs and variables below, once per event-language pair.',
      { total, events: rows.length }
    ),
    ...rows,
    t(
      'Give each event a distinct layout. Highlight the code and expiry or the reset button and fallback URL. For account security, explain the risk and next step. Put ticket replies and status first. Make alert details easy to scan.'
    ),
    t(
      'Use mobile-friendly tables, inline CSS, outer padding and readable text. Include a subject, body, footer, meaningful links and alt text. No scripts, external styles, CDNs or web fonts. Limit each HTML document to 65,536 UTF-8 bytes and each single-line subject to 500 characters.'
    ),
    t(
      'The optional {{logo}} uses the site favicon, falling back to the light logo. Include all other listed variables exactly as spelled.',
      { logo: '{{.LogoURL}}' }
    ),
    events.some((item) => item.value === 'security_audit') &&
      t(
        'For security_audit only, use {{title}} as the subject and {{content}} alone as the HTML. It is a complete document supplied by the server. Add no logo or wrapper.',
        { title: '{{.Title}}', content: '{{.Content}}' }
      ),
    events.some(
      (item) =>
        item.value.startsWith('affiliate_') ||
        item.value === 'user_notification'
    ) &&
      t(
        'Referral examples must not expose names, usernames, email addresses, user IDs, or full order numbers.'
      ),
    t(
      'Return only independent two-line blocks. Repeat the exact first line before every JSON object. Check escaping, required variables and uniqueness. The following example shows the format only.'
    ),
    sample,
  ]
    .filter(Boolean)
    .join('\n\n')
}

function buildUserNotificationExamples(t: TFunction) {
  const example = (label: string, title: string, content: string) =>
    `${t(label)}\n${t('Title')}: ${t(title)}\n${t('Content')}: ${t(content)}`
  return [
    t(
      'Use the examples as copy suggestions only. Follow the event IDs and variables listed for this server.'
    ),
    example(
      'Example: wallet top-up received',
      'Example title: top-up credited',
      'Example content: top-up credited'
    ),
    example(
      'Example: referral commission',
      'Example title: referral commission credited',
      'Example content: referral commission credited'
    ),
    example(
      'Example: registration reward',
      'Example title: referral reward received',
      'Example content: referral reward received'
    ),
    example(
      'Example: partial referral withdrawal',
      'Example title: withdrawal partially paid',
      'Example content: withdrawal partially paid'
    ),
    example(
      'Example: balance warning, 30-minute tier',
      'Example title: balance usage warning',
      'Example content: balance warning 30 minutes'
    ),
    example(
      'Example: balance warning, 10-minute tier',
      'Example title: balance usage warning',
      'Example content: balance warning 10 minutes'
    ),
    t(
      'Referral examples must not expose names, usernames, email addresses, user IDs, or full order numbers.'
    ),
  ].join('\n\n')
}

export function EmailTemplateCopy(props: EmailTemplateCopyProps) {
  const { t } = useTranslation()
  const { copyToClipboard } = useCopyToClipboard()
  const allTemplatesLabel = t('All templates ({{count}})', {
    count: props.defaults.length,
  })

  return (
    <div className='flex min-w-0 flex-wrap items-center gap-2'>
      <Button
        type='button'
        variant='outline'
        size='sm'
        disabled={props.disabled || !isValidEmailTemplateDraft(props.active)}
        onClick={() =>
          void copyToClipboard(buildEmailTemplateBlocks([props.active]))
        }
      >
        <Copy aria-hidden='true' />
        {t('Copy current template')}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={props.disabled}
          render={<Button type='button' size='sm' variant='outline' />}
        >
          <Files aria-hidden='true' />
          {t('Copy template set')}
          <ChevronDown aria-hidden='true' />
        </DropdownMenuTrigger>
        <DropdownMenuContent className='w-max max-w-[min(20rem,90vw)]'>
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('Built-in templates')}</DropdownMenuLabel>
            <DropdownMenuItem
              disabled={!props.defaults.length}
              onClick={() =>
                void copyToClipboard(buildEmailTemplateBlocks(props.defaults))
              }
            >
              {allTemplatesLabel}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() =>
              void copyToClipboard(buildUserNotificationExamples(t))
            }
          >
            {t('Copy user notification examples')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!props.valid}
            onClick={() =>
              void copyToClipboard(buildEmailTemplateBlocks(props.templates))
            }
          >
            {t('Current set including drafts ({{count}})', {
              count: props.templates.length,
            })}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        type='button'
        variant='secondary'
        size='sm'
        disabled={props.disabled || !props.events.length}
        onClick={() =>
          void copyToClipboard(
            buildEmailDesignPrompt(t, props.events, props.templates)
          )
        }
      >
        <WandSparkles aria-hidden='true' />
        {t('Copy AI design prompt')}
      </Button>
    </div>
  )
}
