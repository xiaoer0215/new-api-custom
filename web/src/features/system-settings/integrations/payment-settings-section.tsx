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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Code2, Eye, ShieldAlert } from 'lucide-react'
import * as React from 'react'
import { useFieldArray, useForm, type Resolver } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod'

import { JsonCodeEditor } from '@/components/json-code-editor'
import { MultiSelect, type Option } from '@/components/multi-select'
import { RiskAcknowledgementDialog } from '@/components/risk-acknowledgement-dialog'
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { searchUsers } from '@/features/users/api'
import type { User } from '@/features/users/types'
import { useStatus } from '@/hooks/use-status'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { confirmPaymentCompliance } from '../api'
import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { resolveUSDToCNYRate } from '../general/currency-rate'
import { useUpdateOption } from '../hooks/use-update-option'
import { safeNumberFieldProps } from '../utils/numeric-field'
import { AmountDiscountVisualEditor } from './amount-discount-visual-editor'
import { AmountOptionsVisualEditor } from './amount-options-visual-editor'
import { CreemProductsVisualEditor } from './creem-products-visual-editor'
import { PaymentMethodsVisualEditor } from './payment-methods-visual-editor'
import { PaymentWhitelist } from './payment-whitelist'
import {
  AmountGiftVisualEditor,
  GroupAmountOverridesVisualEditor,
  GroupMinTopupVisualEditor,
  TopupGroupCreditRatioVisualEditor,
} from './topup-json-visual-editors'
import {
  formatJsonForEditor,
  getJsonError,
  normalizeJsonForComparison,
  removeTrailingSlash,
} from './utils'
import { saveWaffoPancakeConfig } from './waffo-pancake-api'
import {
  WaffoPancakeSettingsSection,
  type WaffoPancakeBinding,
  type WaffoPancakeSettingsValues,
} from './waffo-pancake-settings-section'
import {
  type PayMethod,
  WaffoSettingsSection,
  type WaffoSettingsValues,
} from './waffo-settings-section'

function isHttpOriginUrl(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return true

  try {
    const url = new URL(trimmed)
    const isHttpProtocol = url.protocol === 'http:' || url.protocol === 'https:'
    const hasNoPath = url.pathname === '' || url.pathname === '/'
    return isHttpProtocol && hasNoPath && !url.search && !url.hash
  } catch {
    return false
  }
}

const paymentSchema = z.object({
  PayAddress: z.string().refine((value) => {
    const trimmed = value.trim()
    if (!trimmed) return true
    return /^https?:\/\//.test(trimmed)
  }, 'Provide a valid callback URL starting with http:// or https://'),
  EpayId: z.string(),
  EpayKey: z.string(),
  EpaySignType: z.string(),
  EpayMerchantPrivateKey: z.string(),
  EpayPlatformPublicKey: z.string(),
  Price: z.coerce.number().min(0),
  MinTopUp: z.coerce.number().min(0),
  CustomCallbackAddress: z
    .string()
    .refine(
      isHttpOriginUrl,
      'Enter only a top-level callback domain, for example https://api.example.com, without any path.'
    ),
  AllowedCallbackDomains: z.string(),
  ProcessingFeeThreshold: z.coerce.number().min(0),
  ProcessingFeeAmount: z.coerce.number().min(0),
  ProcessingFeeRate: z.coerce.number().min(0).max(100),
  ProcessingFeeMethods: z.string(),
  ProcessingFeeTiers: z
    .array(
      z.object({
        start_amount: z.coerce.number().min(0),
        end_amount: z.coerce.number().min(0),
        fixed_fee: z.coerce.number().min(0),
        rate: z.coerce.number().min(0).max(100).default(0),
      })
    )
    .max(5),
  DeductFeeModeEnabled: z.boolean(),
  DeductFeeModeStartUserID: z.coerce.number().min(0),
  DeductFeeModeWhitelistIDs: z.string(),
  DeductFeeModeHiddenMethods: z.string(),
  UserRestrictions: z.string().superRefine((value, ctx) => {
    const error = getJsonError(value, (parsed) => Array.isArray(parsed))
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error })
  }),
  PayMethods: z.string().superRefine((value, ctx) => {
    const error = getJsonError(value)
    if (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: error,
      })
    }
  }),
  AmountOptions: z.string().superRefine((value, ctx) => {
    const error = getJsonError(value, (parsed) => Array.isArray(parsed))
    if (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: error,
      })
    }
  }),
  AmountDiscount: z.string().superRefine((value, ctx) => {
    const error = getJsonError(
      value,
      (parsed) =>
        !!parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    )
    if (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: error,
      })
    }
  }),
  AmountGift: z.string().superRefine((value, ctx) => {
    const error = getJsonError(
      value,
      (parsed) =>
        !!parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    )
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error })
  }),
  GroupAmountOverrides: z.string().superRefine((value, ctx) => {
    const error = getJsonError(
      value,
      (parsed) =>
        !!parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    )
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error })
  }),
  GroupMinTopup: z.string().superRefine((value, ctx) => {
    const error = getJsonError(
      value,
      (parsed) =>
        !!parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    )
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error })
  }),
  CustomDiscount: z.coerce.number().min(0).max(1),
  TopupGroupCreditRatio: z.string().superRefine((value, ctx) => {
    const error = getJsonError(
      value,
      (parsed) =>
        !!parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    )
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error })
  }),
  StripeApiSecret: z.string(),
  StripeWebhookSecret: z.string(),
  StripePriceId: z.string(),
  StripeUnitPrice: z.coerce.number().min(0),
  StripeMinTopUp: z.coerce.number().min(0),
  StripePromotionCodesEnabled: z.boolean(),
  CreemApiKey: z.string(),
  CreemWebhookSecret: z.string(),
  CreemTestMode: z.boolean(),
  CreemProducts: z.string().superRefine((value, ctx) => {
    const error = getJsonError(value, (parsed) => Array.isArray(parsed))
    if (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: error,
      })
    }
  }),
  WaffoEnabled: z.boolean(),
  WaffoApiKey: z.string(),
  WaffoPrivateKey: z.string(),
  WaffoPublicCert: z.string(),
  WaffoSandboxPublicCert: z.string(),
  WaffoSandboxApiKey: z.string(),
  WaffoSandboxPrivateKey: z.string(),
  WaffoSandbox: z.boolean(),
  WaffoMerchantId: z.string(),
  WaffoCurrency: z.string(),
  WaffoUnitPrice: z.coerce.number().min(0),
  WaffoMinTopUp: z.coerce.number().min(1),
  WaffoNotifyUrl: z.string(),
  WaffoReturnUrl: z.string(),
  WaffoPancakeMerchantID: z.string(),
  WaffoPancakePrivateKey: z.string(),
  WaffoPancakeReturnURL: z.string(),
  WaffoPancakeExchangeRate: z.coerce.number().min(0),
  WaffoPancakeAutoExchangeRate: z.boolean(),
  WaffoPancakeMinTopUp: z.coerce.number().min(1),
})

type PaymentFormValues = z.infer<typeof paymentSchema>
type WaffoFormFieldValues = Omit<WaffoSettingsValues, 'WaffoPayMethods'>
type PaymentBaseFormValues = Omit<
  PaymentFormValues,
  keyof WaffoFormFieldValues | keyof WaffoPancakeSettingsValues
>

const CURRENT_COMPLIANCE_TERMS_VERSION = 'v1'
const paymentTabContentClassName = 'mt-6 min-w-0'

type PaymentComplianceDefaults = {
  confirmed: boolean
  termsVersion: string
  confirmedAt: number
  confirmedBy: number
}

type PaymentSettingsSectionProps = {
  defaultValues: PaymentBaseFormValues
  autoUSDExchangeRateEnabled: boolean
  groupOptions: string[]
  waffoDefaultValues: WaffoSettingsValues
  waffoPancakeDefaultValues: WaffoPancakeSettingsValues
  waffoPancakeProvisionedStoreID?: string
  waffoPancakeProvisionedProductID?: string
  complianceDefaults: PaymentComplianceDefaults
}

function parseWaffoPayMethods(value: string): PayMethod[] {
  try {
    const parsed = JSON.parse(value || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function paymentMethodsListToJson(value: string) {
  return JSON.stringify(
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  )
}

function parsePaymentMethodList(value: string) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function parsePaymentMethodOptions(value: string): Option[] {
  try {
    const parsed: unknown = JSON.parse(value || '[]')
    if (!Array.isArray(parsed)) return []

    const options: Option[] = []
    const seen = new Set<string>()
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const method = item as { type?: unknown; name?: unknown }
      if (typeof method.type !== 'string' || !method.type.trim()) continue
      const type = method.type.trim()
      if (seen.has(type)) continue
      seen.add(type)
      options.push({
        value: type,
        label:
          typeof method.name === 'string' && method.name.trim()
            ? `${method.name.trim()} (${type})`
            : type,
      })
    }
    return options
  } catch {
    return []
  }
}

function normalizeProcessingFeeTiers(
  tiers: PaymentFormValues['ProcessingFeeTiers']
) {
  return JSON.stringify(
    tiers
      .slice(0, 5)
      .filter((tier) => Number(tier.fixed_fee || 0) > 0)
      .map((tier) => ({
        start_amount: Number(tier.start_amount || 0),
        end_amount: Number(tier.end_amount || 0),
        fixed_fee: Number(tier.fixed_fee || 0),
        rate: Number(tier.rate || 0),
      }))
  )
}

type UserPaymentRestriction = {
  user_id: number
  methods: string[]
  message_zh: string
  message_en: string
}

function UserPaymentRestrictionsEditor(props: {
  value: string
  onChange: (value: string) => void
  methodOptions: Option[]
}) {
  const { t } = useTranslation()
  const [keyword, setKeyword] = React.useState('')
  const [users, setUsers] = React.useState<User[]>([])
  const [selectedUsers, setSelectedUsers] = React.useState<number[]>([])
  const [methods, setMethods] = React.useState<string[]>([])
  const [messageZh, setMessageZh] = React.useState('')
  const [messageEn, setMessageEn] = React.useState('')
  const restrictions = React.useMemo<UserPaymentRestriction[]>(() => {
    try {
      const parsed: unknown = JSON.parse(props.value || '[]')
      return Array.isArray(parsed)
        ? parsed.filter((item) => item && Number.isInteger(item.user_id))
        : []
    } catch {
      return []
    }
  }, [props.value])

  React.useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const response = await searchUsers({ keyword, p: 1, page_size: 20 })
        if (!cancelled) setUsers(response.data?.items ?? [])
      } catch {
        if (!cancelled) setUsers([])
      }
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [keyword])

  const apply = () => {
    if (!selectedUsers.length || !methods.length) return
    const next = restrictions.filter(
      (item) => !selectedUsers.includes(item.user_id)
    )
    for (const user_id of selectedUsers) {
      next.push({
        user_id,
        methods,
        message_zh: messageZh.trim(),
        message_en: messageEn.trim(),
      })
    }
    props.onChange(JSON.stringify(next))
    setSelectedUsers([])
  }

  return (
    <div className='space-y-3 rounded-md border p-3'>
      <div className='grid gap-3 md:grid-cols-2'>
        <div className='space-y-2'>
          <Input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('Search users by ID, username, or email')}
          />
          <div className='max-h-36 space-y-1 overflow-y-auto rounded border p-1'>
            {users.map((user) => {
              const selected = selectedUsers.includes(user.id)
              return (
                <button
                  key={user.id}
                  type='button'
                  onClick={() =>
                    setSelectedUsers((current) =>
                      selected
                        ? current.filter((id) => id !== user.id)
                        : [...current, user.id]
                    )
                  }
                  className={`hover:bg-muted block w-full rounded px-2 py-1 text-left text-sm ${selected ? 'bg-muted' : ''}`}
                >
                  {selected ? '✓ ' : ''}#{user.id} {user.username}
                  {user.email ? ` · ${user.email}` : ''}
                </button>
              )
            })}
            {!users.length && (
              <div className='text-muted-foreground px-2 py-1 text-sm'>
                {t('No users found')}
              </div>
            )}
          </div>
          <div className='text-muted-foreground text-xs'>
            {t('Selected user IDs: {{ids}}', {
              ids: selectedUsers.join(', ') || '-',
            })}
          </div>
        </div>
        <div className='space-y-2'>
          <MultiSelect
            options={props.methodOptions}
            selected={methods}
            onChange={setMethods}
            placeholder={t('Select restricted payment methods')}
          />
          <Textarea
            value={messageZh}
            onChange={(event) => setMessageZh(event.target.value)}
            placeholder={t('Custom message in Simplified/Traditional Chinese')}
          />
          <Textarea
            value={messageEn}
            onChange={(event) => setMessageEn(event.target.value)}
            placeholder={t('Custom message in English')}
          />
          <Button
            variant='warning'
            type='button'
            size='sm'
            onClick={apply}
            disabled={!selectedUsers.length || !methods.length}
          >
            {t('Apply restriction to selected users')}
          </Button>
        </div>
      </div>
      {restrictions.length > 0 && (
        <div className='space-y-1 border-t pt-2'>
          {restrictions.map((item) => (
            <div
              key={item.user_id}
              className='flex items-center justify-between gap-2 text-xs'
            >
              <span>
                #{item.user_id}: {item.methods.join(', ')}
              </span>
              <Button
                tone='danger'
                type='button'
                variant='ghost'
                size='sm'
                onClick={() =>
                  props.onChange(
                    JSON.stringify(
                      restrictions.filter(
                        (entry) => entry.user_id !== item.user_id
                      )
                    )
                  )
                }
              >
                {t('Remove')}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function PaymentSettingsSection({
  defaultValues,
  autoUSDExchangeRateEnabled,
  groupOptions,
  waffoDefaultValues,
  waffoPancakeDefaultValues,
  waffoPancakeProvisionedStoreID,
  waffoPancakeProvisionedProductID,
  complianceDefaults,
}: PaymentSettingsSectionProps) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const queryClient = useQueryClient()
  const updateOption = useUpdateOption()
  const initialFormValues = React.useMemo<PaymentFormValues>(
    () => ({
      ...defaultValues,
      UserRestrictions: defaultValues.UserRestrictions || '[]',
      ...waffoDefaultValues,
      ...waffoPancakeDefaultValues,
    }),
    [defaultValues, waffoDefaultValues, waffoPancakeDefaultValues]
  )
  const initialRef = React.useRef(initialFormValues)
  const defaultsSignature = React.useMemo(
    () => JSON.stringify(initialFormValues),
    [initialFormValues]
  )

  const [payMethodsVisualMode, setPayMethodsVisualMode] = React.useState(true)
  const [amountOptionsVisualMode, setAmountOptionsVisualMode] =
    React.useState(true)
  const [amountDiscountVisualMode, setAmountDiscountVisualMode] =
    React.useState(true)
  const [amountGiftVisualMode, setAmountGiftVisualMode] = React.useState(true)
  const [groupAmountOverridesVisualMode, setGroupAmountOverridesVisualMode] =
    React.useState(true)
  const [groupMinTopupVisualMode, setGroupMinTopupVisualMode] =
    React.useState(true)
  const [topupGroupCreditRatioVisualMode, setTopupGroupCreditRatioVisualMode] =
    React.useState(true)
  const [creemProductsVisualMode, setCreemProductsVisualMode] =
    React.useState(true)
  const [showComplianceDialog, setShowComplianceDialog] = React.useState(false)
  const [waffoPayMethods, setWaffoPayMethods] = React.useState<PayMethod[]>(
    () => parseWaffoPayMethods(waffoDefaultValues.WaffoPayMethods)
  )
  const [waffoPancakeSelection, setWaffoPancakeSelection] =
    React.useState<WaffoPancakeBinding>({
      storeID: waffoPancakeProvisionedStoreID ?? '',
      productID: waffoPancakeProvisionedProductID ?? '',
    })
  const [waffoPancakeSavedBinding, setWaffoPancakeSavedBinding] =
    React.useState<WaffoPancakeBinding>({
      storeID: waffoPancakeProvisionedStoreID ?? '',
      productID: waffoPancakeProvisionedProductID ?? '',
    })

  React.useEffect(() => {
    setWaffoPayMethods(parseWaffoPayMethods(waffoDefaultValues.WaffoPayMethods))
  }, [waffoDefaultValues.WaffoPayMethods])

  React.useEffect(() => {
    const nextBinding = {
      storeID: waffoPancakeProvisionedStoreID ?? '',
      productID: waffoPancakeProvisionedProductID ?? '',
    }
    setWaffoPancakeSelection(nextBinding)
    setWaffoPancakeSavedBinding(nextBinding)
  }, [waffoPancakeProvisionedProductID, waffoPancakeProvisionedStoreID])

  const complianceStatements = React.useMemo(
    () => [
      t(
        'You have legally obtained authorization for the connected model APIs, accounts, keys, and quotas.'
      ),
      t(
        'You commit to using upstream APIs, accounts, keys, quotas, and service capabilities only within the scope of lawful authorization obtained from upstream service providers, model service providers, or relevant rights holders, and will not conduct unauthorized resale, trafficking, distribution, or other non-compliant commercialization.'
      ),
      t(
        'If you provide generative AI services to the public in mainland China, you will fulfill legal obligations including filing, security assessment, content safety, complaint handling, generated content labeling, log retention, and personal information protection.'
      ),
      t(
        'You commit not to use this system to implement, assist with, or indirectly implement acts that violate applicable laws and regulations, regulatory requirements, platform rules, public interests, or the lawful rights and interests of third parties.'
      ),
      t(
        'You understand and independently bear legal responsibility arising from deployment, operation, and charging behavior.'
      ),
      t(
        'You understand this compliance reminder is only for risk notice and does not constitute legal advice, a compliance review conclusion, or a guarantee of the legality of your use of this system; you should consult professional legal or compliance advisors based on your actual business scenario.'
      ),
    ],
    [t]
  )

  const complianceRequiredText = t(
    'I have read and understood the above compliance reminder, acknowledge the related legal risks, and confirm that I bear legal responsibility arising from deployment, operation, and charging behavior.'
  )
  const complianceRequiredTextParts = React.useMemo(
    () => [
      {
        type: 'input' as const,
        text: t('I have read and understood the above compliance reminder'),
      },
      { type: 'static' as const, text: t('，') },
      {
        type: 'input' as const,
        text: t('acknowledge the related legal risks'),
      },
      { type: 'static' as const, text: t('，and ') },
      {
        type: 'input' as const,
        text: t(
          'confirm that I bear legal responsibility arising from deployment'
        ),
      },
      { type: 'static' as const, text: t('、') },
      {
        type: 'input' as const,
        text: t('operation and charging behavior'),
      },
    ],
    [t]
  )

  const complianceConfirmed =
    complianceDefaults.confirmed &&
    complianceDefaults.termsVersion === CURRENT_COMPLIANCE_TERMS_VERSION

  const confirmComplianceMutation = useMutation({
    mutationFn: confirmPaymentCompliance,
    onSuccess: (data) => {
      if (data.success) {
        toast.success(t('Compliance confirmed successfully'))
        setShowComplianceDialog(false)
        queryClient.invalidateQueries({ queryKey: ['system-options'] })
      } else {
        handleServerError(data, t('Failed to confirm compliance'))
      }
    },
    onError: (error: Error) => {
      handleServerError(error, t('Failed to confirm compliance'))
    },
  })

  const form = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentSchema) as Resolver<PaymentFormValues>,
    mode: 'onChange', // Enable real-time validation
    defaultValues: {
      ...initialFormValues,
      PayMethods: formatJsonForEditor(initialFormValues.PayMethods),
      AmountOptions: formatJsonForEditor(initialFormValues.AmountOptions),
      AmountDiscount: formatJsonForEditor(initialFormValues.AmountDiscount),
      AmountGift: formatJsonForEditor(initialFormValues.AmountGift),
      GroupAmountOverrides: formatJsonForEditor(
        initialFormValues.GroupAmountOverrides
      ),
      GroupMinTopup: formatJsonForEditor(initialFormValues.GroupMinTopup),
      TopupGroupCreditRatio: formatJsonForEditor(
        initialFormValues.TopupGroupCreditRatio
      ),
      CreemProducts: formatJsonForEditor(initialFormValues.CreemProducts),
    },
  })

  const { fields: feeTiers } = useFieldArray({
    control: form.control,
    name: 'ProcessingFeeTiers',
  })

  const displayedUSDExchangeRate = resolveUSDToCNYRate(
    autoUSDExchangeRateEnabled,
    status?.usd_exchange_rate,
    form.watch('Price')
  )

  const { isSubmitting } = form.formState

  const setPaymentValue = React.useCallback(
    (
      key: keyof PaymentFormValues,
      value: PaymentFormValues[keyof PaymentFormValues]
    ) => {
      form.setValue(
        key as Parameters<typeof form.setValue>[0],
        value as Parameters<typeof form.setValue>[1],
        {
          shouldDirty: true,
          shouldValidate: true,
        }
      )
    },
    [form]
  )

  const setWaffoValue = React.useCallback(
    <K extends keyof WaffoFormFieldValues>(
      key: K,
      value: WaffoFormFieldValues[K]
    ) => {
      setPaymentValue(
        key as keyof PaymentFormValues,
        value as PaymentFormValues[keyof PaymentFormValues]
      )
    },
    [setPaymentValue]
  )

  const setWaffoPancakeValue = React.useCallback(
    <K extends keyof WaffoPancakeSettingsValues>(
      key: K,
      value: WaffoPancakeSettingsValues[K]
    ) => {
      setPaymentValue(
        key as keyof PaymentFormValues,
        value as PaymentFormValues[keyof PaymentFormValues]
      )
    },
    [setPaymentValue]
  )

  React.useEffect(() => {
    const parsedDefaults = JSON.parse(defaultsSignature) as PaymentFormValues
    initialRef.current = parsedDefaults
    form.reset({
      ...parsedDefaults,
      PayMethods: formatJsonForEditor(parsedDefaults.PayMethods),
      AmountOptions: formatJsonForEditor(parsedDefaults.AmountOptions),
      AmountDiscount: formatJsonForEditor(parsedDefaults.AmountDiscount),
      AmountGift: formatJsonForEditor(parsedDefaults.AmountGift),
      GroupAmountOverrides: formatJsonForEditor(
        parsedDefaults.GroupAmountOverrides
      ),
      GroupMinTopup: formatJsonForEditor(parsedDefaults.GroupMinTopup),
      TopupGroupCreditRatio: formatJsonForEditor(
        parsedDefaults.TopupGroupCreditRatio
      ),
      CreemProducts: formatJsonForEditor(parsedDefaults.CreemProducts),
    })
  }, [defaultsSignature, form])

  const onSubmit = async (values: PaymentFormValues) => {
    const sanitized = {
      PayAddress: removeTrailingSlash(values.PayAddress),
      EpayId: values.EpayId.trim(),
      EpayKey: values.EpayKey.trim(),
      EpaySignType: values.EpaySignType,
      EpayMerchantPrivateKey: values.EpayMerchantPrivateKey.trim(),
      EpayPlatformPublicKey: values.EpayPlatformPublicKey.trim(),
      Price: values.Price,
      MinTopUp: values.MinTopUp,
      CustomCallbackAddress: removeTrailingSlash(values.CustomCallbackAddress),
      AllowedCallbackDomains: values.AllowedCallbackDomains.trim(),
      ProcessingFeeThreshold: values.ProcessingFeeThreshold,
      ProcessingFeeAmount: values.ProcessingFeeAmount,
      ProcessingFeeRate: values.ProcessingFeeRate,
      ProcessingFeeMethods: paymentMethodsListToJson(
        values.ProcessingFeeMethods
      ),
      ProcessingFeeTiers: normalizeProcessingFeeTiers(
        values.ProcessingFeeTiers
      ),
      DeductFeeModeEnabled: values.DeductFeeModeEnabled,
      DeductFeeModeStartUserID: values.DeductFeeModeStartUserID,
      DeductFeeModeWhitelistIDs: values.DeductFeeModeWhitelistIDs.trim(),
      DeductFeeModeHiddenMethods: paymentMethodsListToJson(
        values.DeductFeeModeHiddenMethods
      ),
      UserRestrictions: values.UserRestrictions.trim(),
      PayMethods: values.PayMethods.trim(),
      AmountOptions: values.AmountOptions.trim(),
      AmountDiscount: values.AmountDiscount.trim(),
      AmountGift: values.AmountGift.trim(),
      GroupAmountOverrides: values.GroupAmountOverrides.trim(),
      GroupMinTopup: values.GroupMinTopup.trim(),
      CustomDiscount: values.CustomDiscount,
      TopupGroupCreditRatio: values.TopupGroupCreditRatio.trim(),
      StripeApiSecret: values.StripeApiSecret.trim(),
      StripeWebhookSecret: values.StripeWebhookSecret.trim(),
      StripePriceId: values.StripePriceId.trim(),
      StripeUnitPrice: values.StripeUnitPrice,
      StripeMinTopUp: values.StripeMinTopUp,
      StripePromotionCodesEnabled: values.StripePromotionCodesEnabled,
      CreemApiKey: values.CreemApiKey.trim(),
      CreemWebhookSecret: values.CreemWebhookSecret.trim(),
      CreemTestMode: values.CreemTestMode,
      CreemProducts: values.CreemProducts.trim(),
      WaffoEnabled: values.WaffoEnabled,
      WaffoSandbox: values.WaffoSandbox,
      WaffoMerchantId: values.WaffoMerchantId.trim(),
      WaffoCurrency: values.WaffoCurrency.trim() || 'USD',
      WaffoUnitPrice: values.WaffoUnitPrice,
      WaffoMinTopUp: values.WaffoMinTopUp,
      WaffoNotifyUrl: values.WaffoNotifyUrl.trim(),
      WaffoReturnUrl: values.WaffoReturnUrl.trim(),
      WaffoPublicCert: values.WaffoPublicCert.trim(),
      WaffoSandboxPublicCert: values.WaffoSandboxPublicCert.trim(),
      WaffoApiKey: values.WaffoApiKey.trim(),
      WaffoPrivateKey: values.WaffoPrivateKey.trim(),
      WaffoSandboxApiKey: values.WaffoSandboxApiKey.trim(),
      WaffoSandboxPrivateKey: values.WaffoSandboxPrivateKey.trim(),
      WaffoPayMethods: JSON.stringify(waffoPayMethods),
      WaffoPancakeMerchantID: values.WaffoPancakeMerchantID.trim(),
      WaffoPancakePrivateKey: values.WaffoPancakePrivateKey.trim(),
      WaffoPancakeReturnURL: removeTrailingSlash(
        values.WaffoPancakeReturnURL.trim()
      ),
      WaffoPancakeExchangeRate: values.WaffoPancakeExchangeRate,
      WaffoPancakeAutoExchangeRate: values.WaffoPancakeAutoExchangeRate,
      WaffoPancakeMinTopUp: values.WaffoPancakeMinTopUp,
    }

    const initial = {
      PayAddress: removeTrailingSlash(initialRef.current.PayAddress),
      EpayId: initialRef.current.EpayId.trim(),
      EpayKey: initialRef.current.EpayKey.trim(),
      EpaySignType: initialRef.current.EpaySignType,
      EpayMerchantPrivateKey: initialRef.current.EpayMerchantPrivateKey.trim(),
      EpayPlatformPublicKey: initialRef.current.EpayPlatformPublicKey.trim(),
      Price: initialRef.current.Price,
      MinTopUp: initialRef.current.MinTopUp,
      CustomCallbackAddress: removeTrailingSlash(
        initialRef.current.CustomCallbackAddress
      ),
      AllowedCallbackDomains: initialRef.current.AllowedCallbackDomains.trim(),
      ProcessingFeeThreshold: initialRef.current.ProcessingFeeThreshold,
      ProcessingFeeAmount: initialRef.current.ProcessingFeeAmount,
      ProcessingFeeRate: initialRef.current.ProcessingFeeRate,
      ProcessingFeeMethods: paymentMethodsListToJson(
        initialRef.current.ProcessingFeeMethods
      ),
      ProcessingFeeTiers: normalizeProcessingFeeTiers(
        initialRef.current.ProcessingFeeTiers
      ),
      DeductFeeModeEnabled: initialRef.current.DeductFeeModeEnabled,
      DeductFeeModeStartUserID: initialRef.current.DeductFeeModeStartUserID,
      DeductFeeModeWhitelistIDs:
        initialRef.current.DeductFeeModeWhitelistIDs.trim(),
      DeductFeeModeHiddenMethods: paymentMethodsListToJson(
        initialRef.current.DeductFeeModeHiddenMethods
      ),
      UserRestrictions: initialRef.current.UserRestrictions.trim(),
      PayMethods: initialRef.current.PayMethods.trim(),
      AmountOptions: initialRef.current.AmountOptions.trim(),
      AmountDiscount: initialRef.current.AmountDiscount.trim(),
      AmountGift: initialRef.current.AmountGift.trim(),
      GroupAmountOverrides: initialRef.current.GroupAmountOverrides.trim(),
      GroupMinTopup: initialRef.current.GroupMinTopup.trim(),
      CustomDiscount: initialRef.current.CustomDiscount,
      TopupGroupCreditRatio: initialRef.current.TopupGroupCreditRatio.trim(),
      StripeApiSecret: initialRef.current.StripeApiSecret.trim(),
      StripeWebhookSecret: initialRef.current.StripeWebhookSecret.trim(),
      StripePriceId: initialRef.current.StripePriceId.trim(),
      StripeUnitPrice: initialRef.current.StripeUnitPrice,
      StripeMinTopUp: initialRef.current.StripeMinTopUp,
      StripePromotionCodesEnabled:
        initialRef.current.StripePromotionCodesEnabled,
      CreemApiKey: initialRef.current.CreemApiKey.trim(),
      CreemWebhookSecret: initialRef.current.CreemWebhookSecret.trim(),
      CreemTestMode: initialRef.current.CreemTestMode,
      CreemProducts: initialRef.current.CreemProducts.trim(),
      WaffoEnabled: initialRef.current.WaffoEnabled,
      WaffoSandbox: initialRef.current.WaffoSandbox,
      WaffoMerchantId: initialRef.current.WaffoMerchantId.trim(),
      WaffoCurrency: initialRef.current.WaffoCurrency.trim() || 'USD',
      WaffoUnitPrice: initialRef.current.WaffoUnitPrice,
      WaffoMinTopUp: initialRef.current.WaffoMinTopUp,
      WaffoNotifyUrl: initialRef.current.WaffoNotifyUrl.trim(),
      WaffoReturnUrl: initialRef.current.WaffoReturnUrl.trim(),
      WaffoPublicCert: initialRef.current.WaffoPublicCert.trim(),
      WaffoSandboxPublicCert: initialRef.current.WaffoSandboxPublicCert.trim(),
      WaffoApiKey: initialRef.current.WaffoApiKey.trim(),
      WaffoPrivateKey: initialRef.current.WaffoPrivateKey.trim(),
      WaffoSandboxApiKey: initialRef.current.WaffoSandboxApiKey.trim(),
      WaffoSandboxPrivateKey: initialRef.current.WaffoSandboxPrivateKey.trim(),
      WaffoPayMethods: JSON.stringify(
        parseWaffoPayMethods(waffoDefaultValues.WaffoPayMethods)
      ),
      WaffoPancakeMerchantID: initialRef.current.WaffoPancakeMerchantID.trim(),
      WaffoPancakePrivateKey: initialRef.current.WaffoPancakePrivateKey.trim(),
      WaffoPancakeReturnURL: removeTrailingSlash(
        initialRef.current.WaffoPancakeReturnURL.trim()
      ),
      WaffoPancakeExchangeRate: initialRef.current.WaffoPancakeExchangeRate,
      WaffoPancakeAutoExchangeRate:
        initialRef.current.WaffoPancakeAutoExchangeRate,
      WaffoPancakeMinTopUp: initialRef.current.WaffoPancakeMinTopUp,
    }

    const updates: Array<{ key: string; value: string | number | boolean }> = []

    if (sanitized.PayAddress !== initial.PayAddress) {
      updates.push({ key: 'PayAddress', value: sanitized.PayAddress })
    }

    if (sanitized.EpayId !== initial.EpayId) {
      updates.push({ key: 'EpayId', value: sanitized.EpayId })
    }

    if (sanitized.EpayKey && sanitized.EpayKey !== initial.EpayKey) {
      updates.push({ key: 'EpayKey', value: sanitized.EpayKey })
    }

    // Keys go first: the server only accepts RSA once both saved keys work.
    if (
      sanitized.EpayMerchantPrivateKey &&
      sanitized.EpayMerchantPrivateKey !== initial.EpayMerchantPrivateKey
    ) {
      updates.push({
        key: 'payment_setting.epay_merchant_private_key',
        value: sanitized.EpayMerchantPrivateKey,
      })
    }

    if (sanitized.EpayPlatformPublicKey !== initial.EpayPlatformPublicKey) {
      updates.push({
        key: 'payment_setting.epay_platform_public_key',
        value: sanitized.EpayPlatformPublicKey,
      })
    }

    if (sanitized.EpaySignType !== initial.EpaySignType) {
      updates.push({
        key: 'payment_setting.epay_sign_type',
        value: sanitized.EpaySignType,
      })
    }

    if (sanitized.Price !== initial.Price) {
      updates.push({ key: 'Price', value: sanitized.Price })
    }

    if (sanitized.MinTopUp !== initial.MinTopUp) {
      updates.push({ key: 'MinTopUp', value: sanitized.MinTopUp })
    }

    if (sanitized.CustomCallbackAddress !== initial.CustomCallbackAddress) {
      updates.push({
        key: 'CustomCallbackAddress',
        value: sanitized.CustomCallbackAddress,
      })
    }

    if (sanitized.AllowedCallbackDomains !== initial.AllowedCallbackDomains) {
      updates.push({
        key: 'AllowedCallbackDomains',
        value: sanitized.AllowedCallbackDomains,
      })
    }

    const movedPaymentSettings = [
      [
        'payment_setting.processing_fee_threshold',
        sanitized.ProcessingFeeThreshold,
        initial.ProcessingFeeThreshold,
      ],
      [
        'payment_setting.processing_fee_amount',
        sanitized.ProcessingFeeAmount,
        initial.ProcessingFeeAmount,
      ],
      [
        'payment_setting.processing_fee_rate',
        sanitized.ProcessingFeeRate,
        initial.ProcessingFeeRate,
      ],
      [
        'payment_setting.processing_fee_methods',
        sanitized.ProcessingFeeMethods,
        initial.ProcessingFeeMethods,
      ],
      [
        'payment_setting.processing_fee_tiers',
        sanitized.ProcessingFeeTiers,
        initial.ProcessingFeeTiers,
      ],
      [
        'payment_setting.deduct_fee_mode_enabled',
        sanitized.DeductFeeModeEnabled,
        initial.DeductFeeModeEnabled,
      ],
      [
        'payment_setting.deduct_fee_mode_start_user_id',
        sanitized.DeductFeeModeStartUserID,
        initial.DeductFeeModeStartUserID,
      ],
      [
        'payment_setting.deduct_fee_mode_whitelist_ids',
        sanitized.DeductFeeModeWhitelistIDs,
        initial.DeductFeeModeWhitelistIDs,
      ],
      [
        'payment_setting.deduct_fee_mode_hidden_methods',
        sanitized.DeductFeeModeHiddenMethods,
        initial.DeductFeeModeHiddenMethods,
      ],
      [
        'payment_setting.user_restrictions',
        sanitized.UserRestrictions,
        initial.UserRestrictions,
      ],
    ] as const

    for (const [key, value, initialValue] of movedPaymentSettings) {
      if (value !== initialValue) {
        updates.push({ key, value })
      }
    }

    if (
      normalizeJsonForComparison(sanitized.PayMethods) !==
      normalizeJsonForComparison(initial.PayMethods)
    ) {
      updates.push({ key: 'PayMethods', value: sanitized.PayMethods })
    }

    if (
      normalizeJsonForComparison(sanitized.AmountOptions) !==
      normalizeJsonForComparison(initial.AmountOptions)
    ) {
      updates.push({
        key: 'payment_setting.amount_options',
        value: sanitized.AmountOptions,
      })
    }

    if (
      normalizeJsonForComparison(sanitized.AmountDiscount) !==
      normalizeJsonForComparison(initial.AmountDiscount)
    ) {
      updates.push({
        key: 'payment_setting.amount_discount',
        value: sanitized.AmountDiscount,
      })
    }

    const jsonPaymentSettings = [
      ['payment_setting.amount_gift', sanitized.AmountGift, initial.AmountGift],
      [
        'payment_setting.group_amount_overrides',
        sanitized.GroupAmountOverrides,
        initial.GroupAmountOverrides,
      ],
      [
        'payment_setting.group_min_topup',
        sanitized.GroupMinTopup,
        initial.GroupMinTopup,
      ],
      [
        'TopupGroupCreditRatio',
        sanitized.TopupGroupCreditRatio,
        initial.TopupGroupCreditRatio,
      ],
    ] as const
    for (const [key, value, initialValue] of jsonPaymentSettings) {
      if (
        normalizeJsonForComparison(value) !==
        normalizeJsonForComparison(initialValue)
      ) {
        updates.push({ key, value })
      }
    }
    if (sanitized.CustomDiscount !== initial.CustomDiscount) {
      updates.push({
        key: 'payment_setting.custom_discount',
        value: sanitized.CustomDiscount,
      })
    }

    if (
      sanitized.StripeApiSecret &&
      sanitized.StripeApiSecret !== initial.StripeApiSecret
    ) {
      updates.push({ key: 'StripeApiSecret', value: sanitized.StripeApiSecret })
    }

    if (
      sanitized.StripeWebhookSecret &&
      sanitized.StripeWebhookSecret !== initial.StripeWebhookSecret
    ) {
      updates.push({
        key: 'StripeWebhookSecret',
        value: sanitized.StripeWebhookSecret,
      })
    }

    if (sanitized.StripePriceId !== initial.StripePriceId) {
      updates.push({ key: 'StripePriceId', value: sanitized.StripePriceId })
    }

    if (sanitized.StripeUnitPrice !== initial.StripeUnitPrice) {
      updates.push({ key: 'StripeUnitPrice', value: sanitized.StripeUnitPrice })
    }

    if (sanitized.StripeMinTopUp !== initial.StripeMinTopUp) {
      updates.push({ key: 'StripeMinTopUp', value: sanitized.StripeMinTopUp })
    }

    if (
      sanitized.StripePromotionCodesEnabled !==
      initial.StripePromotionCodesEnabled
    ) {
      updates.push({
        key: 'StripePromotionCodesEnabled',
        value: sanitized.StripePromotionCodesEnabled,
      })
    }

    if (
      sanitized.CreemApiKey &&
      sanitized.CreemApiKey !== initial.CreemApiKey
    ) {
      updates.push({ key: 'CreemApiKey', value: sanitized.CreemApiKey })
    }

    if (
      sanitized.CreemWebhookSecret &&
      sanitized.CreemWebhookSecret !== initial.CreemWebhookSecret
    ) {
      updates.push({
        key: 'CreemWebhookSecret',
        value: sanitized.CreemWebhookSecret,
      })
    }

    if (sanitized.CreemTestMode !== initial.CreemTestMode) {
      updates.push({ key: 'CreemTestMode', value: sanitized.CreemTestMode })
    }

    if (
      normalizeJsonForComparison(sanitized.CreemProducts) !==
      normalizeJsonForComparison(initial.CreemProducts)
    ) {
      updates.push({ key: 'CreemProducts', value: sanitized.CreemProducts })
    }

    if (sanitized.WaffoEnabled !== initial.WaffoEnabled) {
      updates.push({ key: 'WaffoEnabled', value: sanitized.WaffoEnabled })
    }

    if (sanitized.WaffoSandbox !== initial.WaffoSandbox) {
      updates.push({ key: 'WaffoSandbox', value: sanitized.WaffoSandbox })
    }

    if (sanitized.WaffoMerchantId !== initial.WaffoMerchantId) {
      updates.push({ key: 'WaffoMerchantId', value: sanitized.WaffoMerchantId })
    }

    if (sanitized.WaffoCurrency !== initial.WaffoCurrency) {
      updates.push({ key: 'WaffoCurrency', value: sanitized.WaffoCurrency })
    }

    if (sanitized.WaffoUnitPrice !== initial.WaffoUnitPrice) {
      updates.push({ key: 'WaffoUnitPrice', value: sanitized.WaffoUnitPrice })
    }

    if (sanitized.WaffoMinTopUp !== initial.WaffoMinTopUp) {
      updates.push({ key: 'WaffoMinTopUp', value: sanitized.WaffoMinTopUp })
    }

    if (sanitized.WaffoNotifyUrl !== initial.WaffoNotifyUrl) {
      updates.push({ key: 'WaffoNotifyUrl', value: sanitized.WaffoNotifyUrl })
    }

    if (sanitized.WaffoReturnUrl !== initial.WaffoReturnUrl) {
      updates.push({ key: 'WaffoReturnUrl', value: sanitized.WaffoReturnUrl })
    }

    if (sanitized.WaffoPublicCert !== initial.WaffoPublicCert) {
      updates.push({ key: 'WaffoPublicCert', value: sanitized.WaffoPublicCert })
    }

    if (sanitized.WaffoSandboxPublicCert !== initial.WaffoSandboxPublicCert) {
      updates.push({
        key: 'WaffoSandboxPublicCert',
        value: sanitized.WaffoSandboxPublicCert,
      })
    }

    if (sanitized.WaffoApiKey) {
      updates.push({ key: 'WaffoApiKey', value: sanitized.WaffoApiKey })
    }

    if (sanitized.WaffoPrivateKey) {
      updates.push({ key: 'WaffoPrivateKey', value: sanitized.WaffoPrivateKey })
    }

    if (sanitized.WaffoSandboxApiKey) {
      updates.push({
        key: 'WaffoSandboxApiKey',
        value: sanitized.WaffoSandboxApiKey,
      })
    }

    if (sanitized.WaffoSandboxPrivateKey) {
      updates.push({
        key: 'WaffoSandboxPrivateKey',
        value: sanitized.WaffoSandboxPrivateKey,
      })
    }

    if (
      normalizeJsonForComparison(sanitized.WaffoPayMethods) !==
      normalizeJsonForComparison(initial.WaffoPayMethods)
    ) {
      updates.push({ key: 'WaffoPayMethods', value: sanitized.WaffoPayMethods })
    }

    const hasWaffoPancakeChanges =
      sanitized.WaffoPancakeMerchantID !== initial.WaffoPancakeMerchantID ||
      sanitized.WaffoPancakePrivateKey.length > 0 ||
      sanitized.WaffoPancakeReturnURL !== initial.WaffoPancakeReturnURL ||
      sanitized.WaffoPancakeExchangeRate !== initial.WaffoPancakeExchangeRate ||
      sanitized.WaffoPancakeAutoExchangeRate !==
        initial.WaffoPancakeAutoExchangeRate ||
      sanitized.WaffoPancakeMinTopUp !== initial.WaffoPancakeMinTopUp ||
      waffoPancakeSelection.storeID !== waffoPancakeSavedBinding.storeID ||
      waffoPancakeSelection.productID !== waffoPancakeSavedBinding.productID

    if (updates.length === 0 && !hasWaffoPancakeChanges) {
      toast.info(t('No changes to save'))
      return
    }

    for (const update of updates) {
      await updateOption.mutateAsync(update)
    }

    if (!hasWaffoPancakeChanges) {
      return
    }

    if (!sanitized.WaffoPancakeMerchantID) {
      toast.error(t('Merchant ID is required'))
      return
    }

    if (!waffoPancakeSelection.storeID || !waffoPancakeSelection.productID) {
      toast.error(t('Pick or create both a store and a product before saving.'))
      return
    }

    try {
      const body = await saveWaffoPancakeConfig({
        merchantID: sanitized.WaffoPancakeMerchantID,
        privateKey: sanitized.WaffoPancakePrivateKey,
        returnURL: sanitized.WaffoPancakeReturnURL,
        storeID: waffoPancakeSelection.storeID,
        productID: waffoPancakeSelection.productID,
        exchangeRate: sanitized.WaffoPancakeExchangeRate,
        autoExchangeRate: sanitized.WaffoPancakeAutoExchangeRate,
        minTopUp: sanitized.WaffoPancakeMinTopUp,
      })

      if (
        body?.message === 'success' &&
        typeof body.data === 'object' &&
        body.data
      ) {
        const saved = body.data as { product_id: string; store_id: string }
        const savedBinding = {
          storeID: saved.store_id,
          productID: saved.product_id,
        }
        setWaffoPancakeSavedBinding(savedBinding)
        setWaffoPancakeSelection(savedBinding)
        queryClient.invalidateQueries({ queryKey: ['system-options'] })
        toast.success(t('Waffo Pancake settings saved'))
        return
      }

      const reason = typeof body?.data === 'string' ? body.data : undefined
      handleServerError(body, undefined, {
        title: reason
          ? `${t('Waffo Pancake save failed')}: ${reason}`
          : t('Waffo Pancake save failed'),
      })
    } catch (error) {
      handleServerError(
        error,
        `${t('Waffo Pancake save failed')}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  const currentFormValues = form.watch()
  const paymentMethodOptions = React.useMemo(() => {
    const options = parsePaymentMethodOptions(currentFormValues.PayMethods)
    const seen = new Set(options.map((option) => option.value))
    const addOption = (value: string, label: string) => {
      if (seen.has(value)) return
      seen.add(value)
      options.push({ value, label: `${label} (${value})` })
    }

    if (
      currentFormValues.StripeApiSecret.trim() ||
      currentFormValues.StripePriceId.trim()
    ) {
      addOption('stripe', 'Stripe')
    }
    if (
      currentFormValues.CreemApiKey.trim() ||
      currentFormValues.CreemProducts.trim() !== '[]'
    ) {
      addOption('creem', 'Creem')
    }
    if (
      currentFormValues.WaffoEnabled &&
      currentFormValues.WaffoMerchantId.trim()
    ) {
      addOption('waffo', 'Waffo')
    }
    if (
      currentFormValues.WaffoPancakeMerchantID.trim() ||
      waffoPancakeSavedBinding.storeID ||
      waffoPancakeSavedBinding.productID
    ) {
      addOption('waffo_pancake', 'Waffo Pancake')
    }
    return options
  }, [
    currentFormValues.PayMethods,
    currentFormValues.StripeApiSecret,
    currentFormValues.StripePriceId,
    currentFormValues.CreemApiKey,
    currentFormValues.CreemProducts,
    currentFormValues.WaffoEnabled,
    currentFormValues.WaffoMerchantId,
    currentFormValues.WaffoPancakeMerchantID,
    waffoPancakeSavedBinding.productID,
    waffoPancakeSavedBinding.storeID,
  ])
  const waffoValues: WaffoSettingsValues = {
    WaffoEnabled: currentFormValues.WaffoEnabled,
    WaffoApiKey: currentFormValues.WaffoApiKey,
    WaffoPrivateKey: currentFormValues.WaffoPrivateKey,
    WaffoPublicCert: currentFormValues.WaffoPublicCert,
    WaffoSandboxPublicCert: currentFormValues.WaffoSandboxPublicCert,
    WaffoSandboxApiKey: currentFormValues.WaffoSandboxApiKey,
    WaffoSandboxPrivateKey: currentFormValues.WaffoSandboxPrivateKey,
    WaffoSandbox: currentFormValues.WaffoSandbox,
    WaffoMerchantId: currentFormValues.WaffoMerchantId,
    WaffoCurrency: currentFormValues.WaffoCurrency,
    WaffoUnitPrice: currentFormValues.WaffoUnitPrice,
    WaffoMinTopUp: currentFormValues.WaffoMinTopUp,
    WaffoNotifyUrl: currentFormValues.WaffoNotifyUrl,
    WaffoReturnUrl: currentFormValues.WaffoReturnUrl,
    WaffoPayMethods: JSON.stringify(waffoPayMethods),
  }
  const waffoPancakeValues: WaffoPancakeSettingsValues = {
    WaffoPancakeMerchantID: currentFormValues.WaffoPancakeMerchantID,
    WaffoPancakePrivateKey: currentFormValues.WaffoPancakePrivateKey,
    WaffoPancakeReturnURL: currentFormValues.WaffoPancakeReturnURL,
    WaffoPancakeExchangeRate: currentFormValues.WaffoPancakeExchangeRate,
    WaffoPancakeAutoExchangeRate:
      currentFormValues.WaffoPancakeAutoExchangeRate,
    WaffoPancakeMinTopUp: currentFormValues.WaffoPancakeMinTopUp,
  }

  return (
    <SettingsSection title={t('Payment Gateway')}>
      {!complianceConfirmed ? (
        <Alert className='border-destructive/25 mb-5 gap-y-2 p-4'>
          <ShieldAlert className='text-destructive h-4 w-4' />
          <AlertTitle className='text-destructive'>
            {t('Compliance confirmation required')}
          </AlertTitle>
          <AlertDescription className='leading-relaxed text-pretty'>
            <div className='space-y-3'>
              <p>
                {t(
                  'Payment, redemption codes, subscription plans, and invitation rewards are locked until the root administrator confirms the compliance terms.'
                )}
              </p>
              <ol className='list-decimal space-y-1 pl-5'>
                {complianceStatements.map((statement) => (
                  <li key={statement}>{statement}</li>
                ))}
              </ol>
            </div>
          </AlertDescription>
          <AlertAction>
            <Button
              type='button'
              size='sm'
              variant='destructive'
              onClick={() => setShowComplianceDialog(true)}
            >
              {t('Confirm compliance')}
            </Button>
          </AlertAction>
        </Alert>
      ) : (
        <Alert className='mb-6'>
          <AlertTitle>{t('Compliance confirmed')}</AlertTitle>
          <AlertDescription>
            {t('Confirmed at {{time}} by user #{{userId}}', {
              time: complianceDefaults.confirmedAt
                ? new Date(
                    complianceDefaults.confirmedAt * 1000
                  ).toLocaleString()
                : '-',
              userId: complianceDefaults.confirmedBy || '-',
            })}
          </AlertDescription>
        </Alert>
      )}

      <RiskAcknowledgementDialog
        open={showComplianceDialog}
        onOpenChange={setShowComplianceDialog}
        title={t('Confirm compliance terms')}
        description={t(
          'This confirmation unlocks payment, redemption code, subscription plan, and invitation reward features. Please read the statements carefully.'
        )}
        items={complianceStatements}
        requiredText={complianceRequiredText}
        requiredTextParts={complianceRequiredTextParts}
        inputPrompt={t('Please type the following text to confirm:')}
        inputPlaceholder={t('Type the confirmation text here')}
        mismatchHint={t('The entered text does not match the required text.')}
        confirmText={t('Confirm and enable')}
        isLoading={confirmComplianceMutation.isPending}
        onConfirm={() => confirmComplianceMutation.mutate()}
      />

      <Form {...form}>
        <SettingsForm
          onSubmit={form.handleSubmit(onSubmit)}
          className={cn(
            'gap-y-8',
            !complianceConfirmed && 'pointer-events-none opacity-40'
          )}
          data-no-autosubmit='true'
        >
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending || isSubmitting}
            saveLabel='Save all settings'
          />
          <Tabs defaultValue='general' className='min-w-0'>
            <div className='overflow-x-auto pb-1'>
              <TabsList className='grid min-w-[44rem] grid-cols-6'>
                <TabsTrigger value='general'>{t('General')}</TabsTrigger>
                <TabsTrigger value='epay'>Epay</TabsTrigger>
                <TabsTrigger value='stripe'>{t('Stripe')}</TabsTrigger>
                <TabsTrigger value='creem'>Creem</TabsTrigger>
                <TabsTrigger value='waffo-pancake'>Waffo Pancake</TabsTrigger>
                <TabsTrigger value='waffo'>Waffo</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value='general' className={paymentTabContentClassName}>
              <div className='space-y-4'>
                <div>
                  <h3 className='text-lg font-medium'>
                    {t('General Settings')}
                  </h3>
                  <p className='text-muted-foreground text-sm'>
                    {t('Shared configuration for all payment gateways')}
                  </p>
                </div>

                <div className='grid gap-6 md:grid-cols-2'>
                  <FormField
                    control={form.control}
                    name='Price'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {t('Price (local currency / USD)')}
                        </FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            step='0.01'
                            min={0}
                            disabled={autoUSDExchangeRateEnabled}
                            {...safeNumberFieldProps(field)}
                            value={
                              autoUSDExchangeRateEnabled
                                ? displayedUSDExchangeRate
                                : field.value
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {autoUSDExchangeRateEnabled
                            ? t(
                                'Current exchange rate: 1 USD = {{rate}} {{currency}}',
                                {
                                  rate: displayedUSDExchangeRate,
                                  currency: 'CNY',
                                }
                              )
                            : t(
                                'How much to charge for each US dollar of balance (Epay)'
                              )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='MinTopUp'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Minimum top-up (USD)')}</FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            step='0.01'
                            min={0}
                            {...safeNumberFieldProps(field)}
                          />
                        </FormControl>
                        <FormDescription>
                          {t('Smallest USD amount users can recharge (Epay)')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name='PayMethods'
                  render={({ field }) => (
                    <FormItem>
                      <div className='mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
                        <FormLabel>{t('Payment methods')}</FormLabel>
                        <Button
                          type='button'
                          variant='outline'
                          size='sm'
                          onClick={() =>
                            setPayMethodsVisualMode(!payMethodsVisualMode)
                          }
                          className='w-full sm:w-auto'
                        >
                          {payMethodsVisualMode ? (
                            <>
                              <Code2 className='mr-2 h-3 w-3' />
                              {t('JSON Editor')}
                            </>
                          ) : (
                            <>
                              <Eye className='mr-2 h-3 w-3' />
                              {t('Visual Editor')}
                            </>
                          )}
                        </Button>
                      </div>
                      <FormControl>
                        {payMethodsVisualMode ? (
                          <PaymentMethodsVisualEditor
                            value={field.value}
                            onChange={field.onChange}
                          />
                        ) : (
                          <JsonCodeEditor
                            value={field.value}
                            onChange={field.onChange}
                            name={field.name}
                            onBlur={field.onBlur}
                            textareaRef={field.ref}
                            placeholder={t(
                              '[{"name":"支付宝","type":"alipay","icon":"SiAlipay"}]'
                            )}
                            heightClassName='h-40 min-h-40 max-h-40'
                            aria-invalid={Boolean(
                              form.formState.errors.PayMethods
                            )}
                          />
                        )}
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Configured as PayMethods JSON. The type value decides which payment flow is used: stripe for Stripe, waffo_pancake for Waffo Pancake, and other values are sent to Epay as the type parameter.'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className='grid gap-6 md:grid-cols-2 md:items-start'>
                  <FormField
                    control={form.control}
                    name='AmountOptions'
                    render={({ field }) => (
                      <FormItem>
                        <div className='mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
                          <FormLabel>{t('Top-up amount options')}</FormLabel>
                          <Button
                            type='button'
                            variant='outline'
                            size='sm'
                            onClick={() =>
                              setAmountOptionsVisualMode(
                                !amountOptionsVisualMode
                              )
                            }
                            className='w-full sm:w-auto'
                          >
                            {amountOptionsVisualMode ? (
                              <>
                                <Code2 className='mr-2 h-3 w-3' />
                                {t('JSON Editor')}
                              </>
                            ) : (
                              <>
                                <Eye className='mr-2 h-3 w-3' />
                                {t('Visual Editor')}
                              </>
                            )}
                          </Button>
                        </div>
                        <FormControl>
                          {amountOptionsVisualMode ? (
                            <AmountOptionsVisualEditor
                              value={field.value}
                              onChange={field.onChange}
                            />
                          ) : (
                            <JsonCodeEditor
                              value={field.value}
                              onChange={field.onChange}
                              name={field.name}
                              onBlur={field.onBlur}
                              textareaRef={field.ref}
                              placeholder='[10, 20, 50, 100]'
                              heightClassName='h-40 min-h-40 max-h-40'
                              aria-invalid={Boolean(
                                form.formState.errors.AmountOptions
                              )}
                            />
                          )}
                        </FormControl>
                        <FormDescription>
                          {t('Preset recharge amounts (JSON array)')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='AmountDiscount'
                    render={({ field }) => (
                      <FormItem>
                        <div className='mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
                          <FormLabel>{t('Amount discount')}</FormLabel>
                          <Button
                            type='button'
                            variant='outline'
                            size='sm'
                            onClick={() =>
                              setAmountDiscountVisualMode(
                                !amountDiscountVisualMode
                              )
                            }
                            className='w-full sm:w-auto'
                          >
                            {amountDiscountVisualMode ? (
                              <>
                                <Code2 className='mr-2 h-3 w-3' />
                                {t('JSON Editor')}
                              </>
                            ) : (
                              <>
                                <Eye className='mr-2 h-3 w-3' />
                                {t('Visual Editor')}
                              </>
                            )}
                          </Button>
                        </div>
                        <FormControl>
                          {amountDiscountVisualMode ? (
                            <AmountDiscountVisualEditor
                              value={field.value}
                              onChange={field.onChange}
                            />
                          ) : (
                            <JsonCodeEditor
                              value={field.value}
                              onChange={field.onChange}
                              name={field.name}
                              onBlur={field.onBlur}
                              textareaRef={field.ref}
                              placeholder='{"100":0.95,"200":0.9}'
                              heightClassName='h-40 min-h-40 max-h-40'
                              aria-invalid={Boolean(
                                form.formState.errors.AmountDiscount
                              )}
                            />
                          )}
                        </FormControl>
                        <FormDescription>
                          {t('Discount map by recharge amount (JSON object)')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className='grid gap-6 md:grid-cols-2'>
                  {(
                    [
                      'AmountGift',
                      'GroupAmountOverrides',
                      'GroupMinTopup',
                      'TopupGroupCreditRatio',
                    ] as const
                  ).map((name) => (
                    <FormField
                      key={name}
                      control={form.control}
                      name={name}
                      render={({ field }) => {
                        const isVisualMode =
                          (name === 'AmountGift' && amountGiftVisualMode) ||
                          (name === 'GroupAmountOverrides' &&
                            groupAmountOverridesVisualMode) ||
                          (name === 'GroupMinTopup' &&
                            groupMinTopupVisualMode) ||
                          (name === 'TopupGroupCreditRatio' &&
                            topupGroupCreditRatioVisualMode)
                        let visualEditor: React.ReactNode = null

                        if (name === 'AmountGift') {
                          visualEditor = (
                            <AmountGiftVisualEditor
                              value={field.value}
                              onChange={field.onChange}
                            />
                          )
                        } else if (name === 'GroupAmountOverrides') {
                          visualEditor = (
                            <GroupAmountOverridesVisualEditor
                              value={field.value}
                              onChange={field.onChange}
                              groupOptions={groupOptions}
                            />
                          )
                        } else if (name === 'GroupMinTopup') {
                          visualEditor = (
                            <GroupMinTopupVisualEditor
                              value={field.value}
                              onChange={field.onChange}
                              groupOptions={groupOptions}
                            />
                          )
                        } else {
                          visualEditor = (
                            <TopupGroupCreditRatioVisualEditor
                              value={field.value}
                              onChange={field.onChange}
                              groupOptions={groupOptions}
                            />
                          )
                        }

                        return (
                          <FormItem
                            className={
                              name === 'GroupAmountOverrides' &&
                              autoUSDExchangeRateEnabled
                                ? 'opacity-60'
                                : undefined
                            }
                          >
                            <div className='mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
                              <FormLabel>{t(name)}</FormLabel>
                              <Button
                                type='button'
                                variant='outline'
                                size='sm'
                                disabled={
                                  name === 'GroupAmountOverrides' &&
                                  autoUSDExchangeRateEnabled
                                }
                                onClick={() => {
                                  if (name === 'AmountGift') {
                                    setAmountGiftVisualMode(
                                      !amountGiftVisualMode
                                    )
                                  } else if (name === 'GroupAmountOverrides') {
                                    setGroupAmountOverridesVisualMode(
                                      !groupAmountOverridesVisualMode
                                    )
                                  } else if (name === 'GroupMinTopup') {
                                    setGroupMinTopupVisualMode(
                                      !groupMinTopupVisualMode
                                    )
                                  } else {
                                    setTopupGroupCreditRatioVisualMode(
                                      !topupGroupCreditRatioVisualMode
                                    )
                                  }
                                }}
                                className='w-full sm:w-auto'
                              >
                                {isVisualMode ? (
                                  <>
                                    <Code2 className='mr-2 h-3 w-3' />
                                    {t('JSON Editor')}
                                  </>
                                ) : (
                                  <>
                                    <Eye className='mr-2 h-3 w-3' />
                                    {t('Visual Editor')}
                                  </>
                                )}
                              </Button>
                            </div>
                            <FormControl>
                              <div
                                className={
                                  name === 'GroupAmountOverrides' &&
                                  autoUSDExchangeRateEnabled
                                    ? 'pointer-events-none'
                                    : undefined
                                }
                              >
                                {isVisualMode ? (
                                  visualEditor
                                ) : (
                                  <JsonCodeEditor
                                    value={field.value}
                                    onChange={field.onChange}
                                    name={field.name}
                                    onBlur={field.onBlur}
                                    textareaRef={field.ref}
                                    heightClassName='h-32 min-h-32 max-h-32'
                                    aria-invalid={Boolean(
                                      form.formState.errors[name]
                                    )}
                                  />
                                )}
                              </div>
                            </FormControl>
                            {name === 'GroupAmountOverrides' &&
                              autoUSDExchangeRateEnabled && (
                                <FormDescription>
                                  {t(
                                    'Automatic exchange rate is enabled. Group recharge amount overrides are ignored.'
                                  )}
                                </FormDescription>
                              )}
                            <FormDescription>
                              {t(
                                'JSON configuration for group-specific top-up behavior'
                              )}
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )
                      }}
                    />
                  ))}
                </div>

                <div className='grid gap-6 md:grid-cols-3'>
                  <FormField
                    control={form.control}
                    name='CustomDiscount'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Custom amount discount')}</FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            step='0.01'
                            min={0}
                            max={1}
                            {...safeNumberFieldProps(field)}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name='AllowedCallbackDomains'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('Allowed dynamic callback domains')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          placeholder='www.uocode.com,uocode.com,*.example.com'
                        />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'When the current host matches this whitelist, payment callback and return URLs use the current host.'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className='rounded-lg border p-4'>
                  <div className='mb-3 font-medium'>
                    {t('Fee deduction mode')}
                  </div>
                  <FormField
                    control={form.control}
                    name='DeductFeeModeEnabled'
                    render={({ field }) => (
                      <SettingsSwitchItem>
                        <SettingsSwitchContent>
                          <FormLabel>
                            {t('Enable fee deduction mode')}
                          </FormLabel>
                          <FormDescription>
                            {t(
                              'Matched users are still charged configured processing fees, but fee wording is hidden on the top-up page.'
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
                  <div className='mt-3 grid gap-3 md:grid-cols-3'>
                    <FormField
                      control={form.control}
                      name='DeductFeeModeStartUserID'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            {t('Deduction mode start user ID')}
                          </FormLabel>
                          <FormControl>
                            <Input
                              type='number'
                              {...safeNumberFieldProps(field)}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name='DeductFeeModeWhitelistIDs'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            {t('Legacy mode whitelist user IDs')}
                          </FormLabel>
                          <FormControl>
                            <Input {...field} placeholder='1, 8, 100, 2500' />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name='DeductFeeModeHiddenMethods'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            {t('Hide payment methods for deduction-mode users')}
                          </FormLabel>
                          <FormControl>
                            <MultiSelect
                              options={paymentMethodOptions}
                              selected={parsePaymentMethodList(field.value)}
                              onChange={(values) =>
                                field.onChange(values.join(','))
                              }
                              placeholder={t('Select items...')}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name='UserRestrictions'
                    render={({ field }) => (
                      <FormItem className='mt-4'>
                        <FormLabel>
                          {t('Per-user payment restrictions')}
                        </FormLabel>
                        <FormControl>
                          <UserPaymentRestrictionsEditor
                            value={field.value}
                            onChange={field.onChange}
                            methodOptions={paymentMethodOptions}
                          />
                        </FormControl>
                        <FormDescription>
                          {t(
                            'Restricted methods remain visible in the wallet. Selecting one shows this message; order creation is also blocked.'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <PaymentWhitelist methodOptions={paymentMethodOptions} />

                <div className='rounded-lg border p-4'>
                  <div className='mb-3 font-medium'>
                    {t('Small payment fee settings')}
                  </div>
                  <div className='grid gap-3 md:grid-cols-2 xl:grid-cols-4'>
                    <FormField
                      control={form.control}
                      name='ProcessingFeeThreshold'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Fee threshold')}</FormLabel>
                          <FormControl>
                            <Input
                              type='number'
                              step='0.01'
                              {...safeNumberFieldProps(field)}
                            />
                          </FormControl>
                          <FormDescription>
                            {t(
                              'Charge a fee below this amount. Set to 0 to disable.'
                            )}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name='ProcessingFeeAmount'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Fixed processing fee')}</FormLabel>
                          <FormControl>
                            <Input
                              type='number'
                              step='0.01'
                              min={0}
                              {...safeNumberFieldProps(field)}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name='ProcessingFeeRate'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Processing fee rate (%)')}</FormLabel>
                          <FormControl>
                            <Input
                              type='number'
                              step='0.01'
                              min={0}
                              max={100}
                              {...safeNumberFieldProps(field)}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name='ProcessingFeeMethods'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            {t('Payment methods that charge a fee')}
                          </FormLabel>
                          <FormControl>
                            <MultiSelect
                              options={paymentMethodOptions}
                              selected={parsePaymentMethodList(field.value)}
                              onChange={(values) =>
                                field.onChange(values.join(','))
                              }
                              placeholder={t('Select items...')}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <div className='mt-4 grid gap-3'>
                    {feeTiers.map((tier, index) => (
                      <div
                        key={tier.id}
                        className='bg-muted/20 grid gap-2 rounded-md border p-3 md:grid-cols-[minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,0.65fr)]'
                      >
                        <FormField
                          control={form.control}
                          name={`ProcessingFeeTiers.${index}.start_amount`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className='text-xs'>
                                {t('Start amount')}
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type='number'
                                  step='0.01'
                                  {...safeNumberFieldProps(field)}
                                />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name={`ProcessingFeeTiers.${index}.end_amount`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className='text-xs'>
                                {t('End amount')}
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type='number'
                                  step='0.01'
                                  {...safeNumberFieldProps(field)}
                                />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name={`ProcessingFeeTiers.${index}.fixed_fee`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className='text-xs'>
                                {t('Fixed fee')}
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type='number'
                                  step='0.01'
                                  {...safeNumberFieldProps(field)}
                                />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name={`ProcessingFeeTiers.${index}.rate`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className='text-xs'>
                                {t('Percentage:')}
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type='number'
                                  step='0.01'
                                  min={0}
                                  max={100}
                                  {...safeNumberFieldProps(field)}
                                />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </TabsContent>

            <TabsContent value='epay' className={paymentTabContentClassName}>
              <div className='space-y-4'>
                <div>
                  <h3 className='text-lg font-medium'>{t('Epay Gateway')}</h3>
                  <p className='text-muted-foreground text-sm'>
                    {t('Configuration for Epay payment integration')}
                  </p>
                </div>

                <Alert>
                  <ShieldAlert className='h-4 w-4' />
                  <AlertTitle>{t('Epay safety reminder')}</AlertTitle>
                  <AlertDescription>
                    {t(
                      'Epay is a payment protocol, not a specific official website. Verify the provider yourself and do not trust random third-party Epay deployments.'
                    )}
                  </AlertDescription>
                </Alert>

                <div className='grid gap-6 md:grid-cols-2'>
                  <FormField
                    control={form.control}
                    name='PayAddress'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Epay endpoint')}</FormLabel>
                        <FormControl>
                          <Input
                            placeholder={t('https://pay.example.com')}
                            {...field}
                            onChange={(event) =>
                              field.onChange(event.target.value)
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {t('Base address provided by your Epay service')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='CustomCallbackAddress'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Callback address')}</FormLabel>
                        <FormControl>
                          <Input
                            placeholder={t('https://gateway.example.com')}
                            {...field}
                            onChange={(event) =>
                              field.onChange(event.target.value)
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {t(
                            'Only enter the site origin, for example https://api.example.com. Do not include any path such as /api/user/epay/notify. Leave blank to use the server address.'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className='grid gap-6 md:grid-cols-2 md:items-start'>
                  <FormField
                    control={form.control}
                    name='EpayId'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Epay merchant ID')}</FormLabel>
                        <FormControl>
                          <Input
                            placeholder='10001'
                            autoComplete='off'
                            {...field}
                            onChange={(event) =>
                              field.onChange(event.target.value)
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='EpaySignType'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Signature type')}</FormLabel>
                        <Select
                          items={[
                            { value: 'MD5', label: 'MD5' },
                            { value: 'RSA', label: 'RSA' },
                          ]}
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <FormControl>
                            <SelectTrigger className='w-full'>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              <SelectItem value='MD5'>MD5</SelectItem>
                              <SelectItem value='RSA'>RSA</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        <FormDescription>
                          {t(
                            'Use the same signature type as in your Epay merchant console'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {currentFormValues.EpaySignType === 'RSA' ? (
                  <div className='grid gap-6 md:grid-cols-2 md:items-start'>
                    <FormField
                      control={form.control}
                      name='EpayMerchantPrivateKey'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Merchant private key')}</FormLabel>
                          <FormControl>
                            <Textarea
                              rows={4}
                              placeholder='MIIEvQIBADANBgkqhkiG9w0BAQEFAASC...'
                              autoComplete='off'
                              spellCheck={false}
                              className='font-mono text-xs break-all'
                              {...field}
                            />
                          </FormControl>
                          <FormDescription>
                            {t('Leave blank to keep the existing key')}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name='EpayPlatformPublicKey'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Platform public key')}</FormLabel>
                          <FormControl>
                            <Textarea
                              rows={4}
                              placeholder='MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A...'
                              autoComplete='off'
                              spellCheck={false}
                              className='font-mono text-xs break-all'
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                ) : (
                  <div className='grid gap-6 md:grid-cols-2'>
                    <FormField
                      control={form.control}
                      name='EpayKey'
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('Epay secret key')}</FormLabel>
                          <FormControl>
                            <Input
                              type='password'
                              placeholder={t('Enter new key to update')}
                              autoComplete='new-password'
                              {...field}
                              onChange={(event) =>
                                field.onChange(event.target.value)
                              }
                            />
                          </FormControl>
                          <FormDescription>
                            {t('Leave blank unless rotating the secret')}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value='stripe' className={paymentTabContentClassName}>
              <div className='space-y-4'>
                <div>
                  <h3 className='text-lg font-medium'>{t('Stripe Gateway')}</h3>
                  <p className='text-muted-foreground text-sm'>
                    {t('Configuration for Stripe payment integration')}
                  </p>
                </div>

                <div className='rounded-md bg-blue-50 p-4 text-sm text-blue-900 dark:bg-blue-950 dark:text-blue-100'>
                  <p className='mb-2 font-medium'>
                    {t('Webhook Configuration:')}
                  </p>
                  <ul className='list-inside list-disc space-y-1'>
                    <li>
                      {t('Webhook URL:')}{' '}
                      <code className='rounded bg-blue-100 px-1 py-0.5 text-xs dark:bg-blue-900'>
                        {'<ServerAddress>/api/stripe/webhook'}
                      </code>
                    </li>
                    <li>
                      {t('Required events:')}{' '}
                      <code className='rounded bg-blue-100 px-1 py-0.5 text-xs dark:bg-blue-900'>
                        {t('checkout.session.completed')}
                      </code>{' '}
                      {t('and')}{' '}
                      <code className='rounded bg-blue-100 px-1 py-0.5 text-xs dark:bg-blue-900'>
                        {t('checkout.session.expired')}
                      </code>
                    </li>
                    <li>
                      {t('Configure at:')}{' '}
                      <a
                        href='https://dashboard.stripe.com/developers'
                        target='_blank'
                        rel='noreferrer'
                        className='underline hover:no-underline'
                      >
                        {t('Stripe Dashboard')}
                      </a>
                    </li>
                  </ul>
                </div>

                <div className='grid gap-6 md:grid-cols-3'>
                  <FormField
                    control={form.control}
                    name='StripeApiSecret'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('API secret')}</FormLabel>
                        <FormControl>
                          <Input
                            type='password'
                            placeholder={t('sk_xxx or rk_xxx')}
                            autoComplete='new-password'
                            {...field}
                            onChange={(event) =>
                              field.onChange(event.target.value)
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {t('Stripe API key (leave blank unless updating)')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='StripeWebhookSecret'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Webhook secret')}</FormLabel>
                        <FormControl>
                          <Input
                            type='password'
                            placeholder={t('whsec_xxx')}
                            autoComplete='new-password'
                            {...field}
                            onChange={(event) =>
                              field.onChange(event.target.value)
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {t(
                            'Webhook signing secret (leave blank unless updating)'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='StripePriceId'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Price ID')}</FormLabel>
                        <FormControl>
                          <Input
                            placeholder={t('price_xxx')}
                            {...field}
                            onChange={(event) =>
                              field.onChange(event.target.value)
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {t('Stripe product price ID')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className='grid gap-6 md:grid-cols-3'>
                  <FormField
                    control={form.control}
                    name='StripeUnitPrice'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {t('Unit price (local currency / USD)')}
                        </FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            step='0.01'
                            min={0}
                            {...safeNumberFieldProps(field)}
                          />
                        </FormControl>
                        <FormDescription>
                          {t('e.g., 8 means 8 local currency per USD')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='StripeMinTopUp'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Minimum top-up (USD)')}</FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            step='0.01'
                            min={0}
                            {...safeNumberFieldProps(field)}
                          />
                        </FormControl>
                        <FormDescription>
                          {t('Minimum recharge amount in USD')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='StripePromotionCodesEnabled'
                    render={({ field }) => (
                      <SettingsSwitchItem>
                        <SettingsSwitchContent>
                          <FormLabel>{t('Promotion codes')}</FormLabel>
                          <FormDescription>
                            {t('Allow users to enter promo codes')}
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
                </div>
              </div>
            </TabsContent>

            <TabsContent value='creem' className={paymentTabContentClassName}>
              <div className='space-y-4'>
                <div>
                  <h3 className='text-lg font-medium'>{t('Creem Gateway')}</h3>
                  <p className='text-muted-foreground text-sm'>
                    {t('Configuration for Creem payment integration')}
                  </p>
                </div>

                <div className='rounded-md bg-blue-50 p-4 text-sm text-blue-900 dark:bg-blue-950 dark:text-blue-100'>
                  <p className='mb-2 font-medium'>
                    {t('Webhook Configuration:')}
                  </p>
                  <ul className='list-inside list-disc space-y-1'>
                    <li>
                      {t('Webhook URL:')}{' '}
                      <code className='rounded bg-blue-100 px-1 py-0.5 text-xs dark:bg-blue-900'>
                        {'<ServerAddress>/api/creem/webhook'}
                      </code>
                    </li>
                    <li>{t('Configure in your Creem dashboard')}</li>
                  </ul>
                </div>

                <div className='grid gap-6 md:grid-cols-2'>
                  <FormField
                    control={form.control}
                    name='CreemApiKey'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('API Key')}</FormLabel>
                        <FormControl>
                          <Input
                            type='password'
                            placeholder={t('Enter Creem API key')}
                            autoComplete='new-password'
                            {...field}
                            onChange={(event) =>
                              field.onChange(event.target.value)
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {t('Creem API key (leave blank unless updating)')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='CreemWebhookSecret'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Webhook Secret')}</FormLabel>
                        <FormControl>
                          <Input
                            type='password'
                            placeholder={t('Enter webhook secret')}
                            autoComplete='new-password'
                            {...field}
                            onChange={(event) =>
                              field.onChange(event.target.value)
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {t(
                            'Webhook signing secret (leave blank unless updating)'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name='CreemTestMode'
                  render={({ field }) => (
                    <SettingsSwitchItem>
                      <SettingsSwitchContent>
                        <FormLabel>{t('Test Mode')}</FormLabel>
                        <FormDescription>
                          {t('Enable test mode for Creem payments')}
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
                  name='CreemProducts'
                  render={({ field }) => (
                    <FormItem>
                      <div className='mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
                        <FormLabel>{t('Products')}</FormLabel>
                        <Button
                          type='button'
                          variant='outline'
                          size='sm'
                          onClick={() =>
                            setCreemProductsVisualMode(!creemProductsVisualMode)
                          }
                          className='w-full sm:w-auto'
                        >
                          {creemProductsVisualMode ? (
                            <>
                              <Code2 className='mr-2 h-3 w-3' />
                              {t('JSON Editor')}
                            </>
                          ) : (
                            <>
                              <Eye className='mr-2 h-3 w-3' />
                              {t('Visual Editor')}
                            </>
                          )}
                        </Button>
                      </div>
                      <FormControl>
                        {creemProductsVisualMode ? (
                          <CreemProductsVisualEditor
                            value={field.value}
                            onChange={field.onChange}
                          />
                        ) : (
                          <JsonCodeEditor
                            value={field.value}
                            onChange={field.onChange}
                            name={field.name}
                            onBlur={field.onBlur}
                            textareaRef={field.ref}
                            placeholder='[{"name":"Basic","productId":"prod_xxx","price":10,"quota":500000,"currency":"USD"}]'
                            heightClassName='h-40 min-h-40 max-h-40'
                            aria-invalid={Boolean(
                              form.formState.errors.CreemProducts
                            )}
                          />
                        )}
                      </FormControl>
                      <FormDescription>
                        {t('Configure Creem products. Provide a JSON array.')}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </TabsContent>

            <TabsContent
              value='waffo-pancake'
              className={paymentTabContentClassName}
            >
              <WaffoPancakeSettingsSection
                defaultValues={waffoPancakeDefaultValues}
                values={waffoPancakeValues}
                onValueChange={setWaffoPancakeValue}
                selectedBinding={waffoPancakeSelection}
                savedBinding={waffoPancakeSavedBinding}
                onSelectedBindingChange={setWaffoPancakeSelection}
              />
            </TabsContent>

            <TabsContent value='waffo' className={paymentTabContentClassName}>
              <WaffoSettingsSection
                values={waffoValues}
                onValueChange={setWaffoValue}
                payMethods={waffoPayMethods}
                onPayMethodsChange={setWaffoPayMethods}
              />
            </TabsContent>
          </Tabs>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
