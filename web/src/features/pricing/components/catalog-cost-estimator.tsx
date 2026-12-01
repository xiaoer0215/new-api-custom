import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'

import { evaluateBillingExpression } from '../lib/billing-expression/runtime'
import { calculateTokenPrice } from '../lib/price'
import type { PricingModel } from '../types'

export function CatalogCostEstimator({
  model,
  ratio,
  group,
}: {
  model: PricingModel
  ratio: number
  group: string
}) {
  const { t, i18n } = useTranslation()
  const [values, setValues] = useState(['1000', '500', '100'])
  const [p, c, requests] = values.map(Number)
  if (model.quota_type !== 0 || model.billing_plugin_variants?.length)
    return null
  const money = (n: number) =>
    Number.isFinite(n)
      ? '$' +
        n.toLocaleString(toIntlLocale(i18n.language), {
          minimumFractionDigits: 4,
          maximumFractionDigits: 8,
        })
      : '—'
  let input = NaN,
    output = NaN,
    total = NaN
  if (values.every((v) => /^\d+$/.test(v) && Number.isSafeInteger(Number(v)))) {
    const factor = (ratio * requests) / 1_000_000
    if (model.billing_mode === 'tiered_expr') {
      const expr = model.billing_expr ?? ''
      const evaluate = (completion: number) =>
        evaluateBillingExpression(expr, {
          tokens: {
            p,
            c: completion,
            len: p,
            cr: 0,
            cc: 0,
            cc1h: 0,
            cc12h: 0,
            img: 0,
            img_o: 0,
            img_cr: 0,
            ai: 0,
            ao: 0,
          },
        })
      const full = evaluate(c)
      const prompt = evaluate(0)
      if (full.status === 'success') {
        total = full.cost * factor
        if (
          full.billingUnit !== 'request' &&
          prompt.status === 'success' &&
          prompt.matchedTier === full.matchedTier &&
          prompt.cost <= full.cost
        ) {
          input = prompt.cost * factor
          output = (full.cost - prompt.cost) * factor
        }
      }
    } else {
      input = calculateTokenPrice(model, 'input', 1) * p * factor
      output = calculateTokenPrice(model, 'output', 1) * c * factor
      total = input + output
    }
  }
  return (
    <section className='rounded-xl border bg-white shadow-sm dark:bg-slate-900'>
      <h2 className='border-b bg-slate-50 px-4 py-3 text-sm font-semibold'>
        {t('Cost estimator')}
      </h2>
      <div className='space-y-2 p-4'>
        {[t('Input tokens'), t('Output tokens'), t('Requests')].map(
          (label, i) => (
            <label
              className='flex items-center justify-between gap-3 text-xs'
              key={i}
            >
              {label}
              <Input
                type='number'
                min='0'
                step='1'
                value={values[i]}
                onChange={(e) =>
                  setValues(
                    values.map((v, j) => (i === j ? e.target.value : v))
                  )
                }
                className='h-8 w-28 text-right font-mono'
              />
            </label>
          )
        )}
        <div className='flex justify-between border-y py-3 text-xs'>
          {t('Input')} {money(input)}{' '}
          <span>
            {t('Output')} {money(output)}
          </span>
        </div>
        <div className='flex items-center justify-between text-sm'>
          {t('Estimated cost')}
          <output className='font-mono text-lg font-bold text-red-600'>
            {money(total)}
          </output>
        </div>
        <p className='text-xs text-slate-500'>
          {group} ×{ratio.toFixed(2)} · {t('Excludes cached tokens')}
        </p>
      </div>
    </section>
  )
}
