import { describe, expect, it } from 'vitest'

import type { EmailTemplate } from '../email-template-api'
import {
  EMAIL_TEMPLATE_BUNDLE_PREFIX,
  EMAIL_TEMPLATE_IMPORT_PREFIX,
  buildEmailTemplateBlocks,
  buildEmailTemplateBundleText,
  emailTemplateVariables,
  isValidEmailTemplateDraft,
  parseEmailTemplateImportText,
  validateEmailTemplateImport,
} from '../email-template-import'

const verification: EmailTemplate = {
  event: 'verification',
  language: 'zh-CN',
  subject: '{{.SystemName}} {{.Code}}',
  html: '<p>{{.SystemName}} {{.Code}} {{.Minutes}}</p>',
}
const passwordReset: EmailTemplate = {
  event: 'password_reset',
  language: 'en',
  subject: '{{.SystemName}} {{.Link}}',
  html: '<p>{{.SystemName}} {{.Link}} {{.Minutes}}</p>',
}

describe('parseEmailTemplateImportText', () => {
  it('builds a downloadable bundle that can be imported again', () => {
    const text = buildEmailTemplateBundleText([verification, passwordReset])

    expect(JSON.parse(text)).toEqual({
      templates: [verification, passwordReset],
    })
    expect(parseEmailTemplateImportText(text)).toEqual([
      verification,
      passwordReset,
    ])
  })

  it('accepts plain JSON files with a template array', () => {
    expect(
      parseEmailTemplateImportText(
        JSON.stringify({ templates: [verification, passwordReset] })
      )
    ).toEqual([verification, passwordReset])
  })

  it('parses a bundle envelope containing multiple templates', () => {
    const text = `${EMAIL_TEMPLATE_BUNDLE_PREFIX}${JSON.stringify({
      templates: [verification, passwordReset],
    })}`

    expect(parseEmailTemplateImportText(text)).toEqual([
      verification,
      passwordReset,
    ])
  })

  it('parses consecutive single-template blocks from the existing export format', () => {
    const text = [verification, passwordReset]
      .map((item) => `${EMAIL_TEMPLATE_IMPORT_PREFIX}${JSON.stringify(item)}`)
      .join('\n\n')

    expect(parseEmailTemplateImportText(text)).toEqual([
      verification,
      passwordReset,
    ])
  })

  it('rejects a bundle with an invalid JSON block', () => {
    expect(() =>
      parseEmailTemplateImportText(
        `${EMAIL_TEMPLATE_IMPORT_PREFIX}{invalid json}`
      )
    ).toThrow()
  })
})

describe('validateEmailTemplateImport', () => {
  it('round-trips all 15 events in all 3 languages', () => {
    const defaults = Object.entries(emailTemplateVariables).flatMap(
      ([event, variables]) =>
        (['zh-CN', 'zh-TW', 'en'] as const).map((language) => {
          const allowed = variables.filter((name) => name !== 'LogoURL')
          return {
            event,
            language,
            subject:
              event === 'security_audit' ? '{{.Title}}' : '{{.SystemName}}',
            html:
              event === 'security_audit'
                ? '{{.Content}}'
                : [
                    '<p>',
                    allowed
                      .map((name) => ['{{.', name, '}}'].join(''))
                      .join(' '),
                    '</p>',
                  ].join(''),
          }
        })
    )
    expect(defaults).toHaveLength(45)
    const copied = buildEmailTemplateBlocks(defaults)
    const imported = validateEmailTemplateImport(
      parseEmailTemplateImportText(copied),
      defaults
    )
    expect(imported).toEqual(defaults)
  })

  it('allows a conditional logo when importing a verification template', () => {
    const withLogo = {
      ...verification,
      html: [
        '{{if .LogoURL}}<img src="{{.LogoURL}}" alt="{{.SystemName}}">{{end}}',
        verification.html,
      ].join(''),
    }
    expect(validateEmailTemplateImport([withLogo], [verification])).toEqual([
      withLogo,
    ])
  })

  it('rejects variables that are not declared by the selected event', () => {
    expect(
      isValidEmailTemplateDraft({
        ...verification,
        html: '<p>{{.SystemName}} {{.Code}} {{.Minutes}} {{.UserID}}</p>',
      })
    ).toBe(false)
  })

  it.each([
    [
      'topup_credited',
      '{{.Amount}} {{.PaidAmount}} {{.PaymentMethod}} {{.TradeNo}} {{.CompletedAt}}',
      '',
    ],
    [
      'affiliate_commission',
      '{{.Commission}} {{.Percentage}} {{.CommissionKind}} {{.State}} {{.AvailableAt}}',
      '{{.Invitee}} {{.TradeNo}} {{.TopUpAmount}}',
    ],
    [
      'affiliate_withdrawal',
      '{{.RequestedAmount}} {{.PaidAmount}} {{.ReturnedAmount}} {{.AccountType}} {{.Status}} {{.ProcessedAt}}',
      '{{.ReviewNote}} {{.WithdrawalID}}',
    ],
    ['quota_time_warning', '{{.Rate}} {{.Balance}} {{.Minutes}} {{.Tier}}', ''],
  ])(
    'accepts %s only on supporting servers, including compatible legacy placeholders',
    (event, html, legacy) => {
      const item = { ...verification, event, subject: '{{.SystemName}}', html }
      expect(validateEmailTemplateImport([item], [item])).toEqual([item])
      expect(() =>
        validateEmailTemplateImport([item], [verification])
      ).toThrow()
      expect(
        isValidEmailTemplateDraft({
          ...item,
          html: `${html}${legacy}{{.LogoURL}}`,
        })
      ).toBe(true)
      expect(
        isValidEmailTemplateDraft({ ...item, html: `${html}{{.UserID}}` })
      ).toBe(false)
      for (const field of html.split(' ')) {
        expect(
          isValidEmailTemplateDraft({ ...item, html: html.replace(field, '') })
        ).toBe(false)
      }
    }
  )

  it('rejects an audit template that adds extra fields to Title and Content', () => {
    const audit = {
      ...verification,
      event: 'security_audit',
      subject: '{{.Title}}',
      html: '{{.Content}}',
    }
    expect(() =>
      validateEmailTemplateImport(
        [{ ...audit, html: '{{.LogoURL}}{{.Content}}' }],
        [audit]
      )
    ).toThrow()
  })

  it('maps each template by event and language', () => {
    const imported = validateEmailTemplateImport(
      [passwordReset, verification],
      [verification, passwordReset]
    )

    expect(imported.map((item) => `${item.event}:${item.language}`)).toEqual([
      'password_reset:en',
      'verification:zh-CN',
    ])
  })

  it('rejects duplicate event-language pairs before applying a bundle', () => {
    expect(() =>
      validateEmailTemplateImport(
        [verification, { ...verification, subject: 'Duplicate {{.Code}}' }],
        [verification]
      )
    ).toThrow()
  })

  it('rejects a template that omits required event variables', () => {
    expect(() =>
      validateEmailTemplateImport(
        [
          {
            ...verification,
            subject: '{{.SystemName}}',
            html: '<p>{{.SystemName}} {{.Minutes}}</p>',
          },
        ],
        [verification]
      )
    ).toThrow()
  })
})
