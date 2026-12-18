import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { v4 as uuid } from 'uuid'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

type Rule = {
  type: 'fingerprint_mismatch' | 'total_score_below' | 'section_status'
  threshold?: number
  section?: string
  status?: string
}
export type AuditRules = {
  match: string
  expected_model: string
  rules: Rule[]
}

export function ChanshuiRules({
  value,
  onChange,
}: {
  value: AuditRules
  onChange: (value: AuditRules) => void
}) {
  const { t } = useTranslation()
  const [ruleKeys, setRuleKeys] = useState(() => value.rules.map(() => uuid()))
  function update(index: number, rule: Rule) {
    onChange({
      ...value,
      rules: value.rules.map((old, i) => (i === index ? rule : old)),
    })
  }
  return (
    <section className='min-w-0 space-y-3 rounded-lg border p-3'>
      <h3 className='text-sm font-medium'>{t('Audit rules')}</h3>
      <div className='mt-3 grid gap-3'>
        <NativeSelect
          className='w-full'
          aria-label={t('Audit rules')}
          value={value.match}
          onChange={(e) => onChange({ ...value, match: e.target.value })}
        >
          <NativeSelectOption value='any'>
            {t('Match any rule')}
          </NativeSelectOption>
          <NativeSelectOption value='all'>
            {t('Match all rules')}
          </NativeSelectOption>
        </NativeSelect>
        {value.rules.some((rule) => rule.type === 'fingerprint_mismatch') && (
          <label>
            {t('Expected model (optional)')}
            <Input
              value={value.expected_model ?? ''}
              maxLength={256}
              onChange={(e) =>
                onChange({ ...value, expected_model: e.target.value })
              }
            />
          </label>
        )}
        {value.rules.map((rule, index) => (
          <div
            key={ruleKeys[index]}
            className='grid min-w-0 gap-2 border-t pt-3'
          >
            <NativeSelect
              className='w-full'
              aria-label={t('Rules')}
              value={rule.type}
              onChange={(e) => {
                const type = e.target.value
                if (type === 'section_status') {
                  update(index, { type, section: 'tools', status: 'fail' })
                } else if (type === 'total_score_below') {
                  update(index, { type, threshold: 80 })
                } else update(index, { type: 'fingerprint_mismatch' })
              }}
            >
              <NativeSelectOption value='fingerprint_mismatch'>
                {t('Model fingerprint mismatch')}
              </NativeSelectOption>
              <NativeSelectOption value='total_score_below'>
                {t('Total score below (all sections)')}
              </NativeSelectOption>
              <NativeSelectOption value='section_status'>
                {t('Section status matches')}
              </NativeSelectOption>
            </NativeSelect>
            {rule.type === 'total_score_below' && (
              <Input
                className='w-full'
                aria-label={t('Total score below (all sections)')}
                type='number'
                min={0}
                max={100}
                step='any'
                value={rule.threshold ?? ''}
                onChange={(e) =>
                  update(index, {
                    ...rule,
                    threshold: Number.isFinite(e.target.valueAsNumber)
                      ? e.target.valueAsNumber
                      : undefined,
                  })
                }
              />
            )}
            {rule.type === 'section_status' && (
              <>
                <NativeSelect
                  className='w-full'
                  aria-label={t('Audit section')}
                  value={rule.section}
                  onChange={(e) =>
                    update(index, { ...rule, section: e.target.value })
                  }
                >
                  {[
                    'tools',
                    'web',
                    'cache',
                    'injection',
                    'knowledge',
                    'token_inflation',
                    'vision',
                  ].map((section) => (
                    <NativeSelectOption key={section} value={section}>
                      {section}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <Input
                  className='w-full'
                  aria-label={t('Status')}
                  maxLength={64}
                  value={rule.status ?? ''}
                  onChange={(e) =>
                    update(index, { ...rule, status: e.target.value })
                  }
                />
              </>
            )}
            {value.rules.length > 1 && (
              <Button
                tone='danger'
                size='sm'
                variant='ghost'
                onClick={() => {
                  setRuleKeys(ruleKeys.filter((_, i) => i !== index))
                  onChange({
                    ...value,
                    rules: value.rules.filter((_, i) => i !== index),
                  })
                }}
              >
                {t('Remove')}
              </Button>
            )}
          </div>
        ))}
        {value.rules.length < 10 && (
          <Button
            variant='outline'
            size='sm'
            onClick={() => {
              setRuleKeys([...ruleKeys, uuid()])
              onChange({
                ...value,
                rules: [
                  ...value.rules,
                  { type: 'total_score_below', threshold: 80 },
                ],
              })
            }}
          >
            {t('Add rule')}
          </Button>
        )}
      </div>
    </section>
  )
}
