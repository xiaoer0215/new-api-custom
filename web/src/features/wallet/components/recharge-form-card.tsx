import {
  ArrowUpRight,
  Check,
  CreditCard,
  ExternalLink,
  Loader2,
  Ticket,
  WalletCards,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { localizedNavigationHref } from '@/i18n/language-routing'
import { formatLocalCurrencyAmount } from '@/lib/currency'
import { formatCredits, formatTimestampToDate } from '@/lib/format'
import { redemptionCampaignLabel } from '@/lib/redemption-campaign'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { previewTopupCode } from '../api'
import {
  calculatePresetPricing,
  topupAmountToCredits,
  formatCurrency,
  getMinTopupAmount,
  getPaymentIcon,
  getProcessingFeeForAmount,
} from '../lib'
import type {
  CreemProduct,
  PaymentMethod,
  PresetAmount,
  TopupInfo,
  WaffoPayMethod,
} from '../types'
import { CreemProductsSection } from './creem-products-section'

interface RechargeFormCardProps {
  topupInfo: TopupInfo | null
  presetAmounts: PresetAmount[]
  selectedPreset: number | null
  onSelectPreset: (preset: PresetAmount) => void
  topupAmount: number
  onTopupAmountChange: (amount: number) => void
  paymentAmount: number
  processingFee: number
  paymentMethodType: string
  calculating: boolean
  onPaymentMethodSelect: (method: PaymentMethod) => void
  paymentLoading: string | null
  redemptionCode: string
  onRedemptionCodeChange: (code: string) => void
  onRedeem: () => void
  redeeming: boolean
  topupLink?: string
  loading?: boolean
  priceRatio?: number
  usdExchangeRate?: number
  autoUSDExchangeRateEnabled?: boolean
  creemProducts?: CreemProduct[]
  enableCreemTopup?: boolean
  onCreemProductSelect?: (product: CreemProduct) => void
  enableWaffoTopup?: boolean
  waffoPayMethods?: WaffoPayMethod[]
  waffoMinTopup?: number
  onWaffoMethodSelect?: (method: WaffoPayMethod, index: number) => void
  enableWaffoPancakeTopup?: boolean
}

export function RechargeFormCard(props: RechargeFormCardProps) {
  const { t } = useTranslation()
  const [operation, setOperation] = useState<'topup' | 'redeem'>('topup')
  const [localAmount, setLocalAmount] = useState(
    String(props.topupAmount || '')
  )
  const [previewingRedemption, setPreviewingRedemption] = useState(false)
  const [redemptionPreviewError, setRedemptionPreviewError] = useState('')
  const previewRequest = useRef(0)
  const [previewCode, setPreviewCode] = useState('')
  const [redemptionPreview, setRedemptionPreview] = useState<{
    eligible: boolean
    reason?: string
    quota: number
    starts_at: number
    expires_at: number
    campaign: string
  } | null>(null)

  const redemptionEnabled = props.topupInfo?.enable_redemption !== false
  const hasStandardMethods = (props.topupInfo?.pay_methods?.length ?? 0) > 0
  const hasWaffoMethods = (props.waffoPayMethods?.length ?? 0) > 0
  const hasOnlineTopup = Boolean(
    props.topupInfo?.enable_online_topup ||
    props.topupInfo?.enable_stripe_topup ||
    props.enableWaffoTopup ||
    props.enableWaffoPancakeTopup
  )
  const topupGroupRatio =
    Number(props.topupInfo?.topup_group_ratio) > 0
      ? Number(props.topupInfo?.topup_group_ratio)
      : 1

  useEffect(() => {
    setLocalAmount((previous) =>
      previous === '' && props.topupAmount === 0
        ? previous
        : String(props.topupAmount || '')
    )
  }, [props.topupAmount])

  useEffect(() => {
    previewRequest.current += 1
    setPreviewingRedemption(false)
    setRedemptionPreview(null)
    setRedemptionPreviewError('')
  }, [props.redemptionCode, redemptionEnabled])

  const previewRedemption = async () => {
    const code = props.redemptionCode.trim()
    if (!code || previewingRedemption) return
    const request = ++previewRequest.current
    setPreviewCode(code)
    setRedemptionPreview(null)
    setPreviewingRedemption(true)
    setRedemptionPreviewError('')
    try {
      const result = await previewTopupCode(code)
      if (request !== previewRequest.current) return
      if (result.success && result.data) {
        setRedemptionPreview(result.data)
        return
      }
      setRedemptionPreviewError(
        result.message ||
          'Unable to preview this code. Check the code and try again.'
      )
    } catch (error) {
      if (request !== previewRequest.current) return
      setRedemptionPreviewError(
        getServerErrorMessage(
          error,
          t('Unable to preview this code. Check the code and try again.')
        )
      )
    } finally {
      if (request === previewRequest.current) setPreviewingRedemption(false)
    }
  }

  const updateAmount = (value: string) => {
    setLocalAmount(value)
    const amount = Number(value)
    if (Number.isFinite(amount) && amount >= 0) {
      props.onTopupAmountChange(amount)
    }
  }

  const paymentButton = (
    method: PaymentMethod,
    methodFee: number,
    disabled: boolean,
    disabledReason?: string
  ) => {
    const button = (
      <Button
        key={method.type}
        type='button'
        variant='outline'
        disabled={disabled || Boolean(props.paymentLoading)}
        aria-pressed={method.type === props.paymentMethodType}
        aria-label={
          disabledReason ? `${method.name}. ${disabledReason}` : method.name
        }
        onClick={() => props.onPaymentMethodSelect(method)}
        className={cn(
          'wallet-sketch-method',
          method.type === props.paymentMethodType && 'is-current'
        )}
      >
        {props.paymentLoading === method.type ? (
          <Loader2 className='size-4 animate-spin' />
        ) : (
          getPaymentIcon(method.type, 'size-4', method.icon, method.name)
        )}
        <span className='wallet-sketch-method-copy'>
          <span title={method.name}>{method.name}</span>
          {disabledReason && <small>{disabledReason}</small>}
        </span>
        {!disabledReason && methodFee > 0 && (
          <small className='wallet-sketch-method-fee'>
            {t('Fee')} {formatCurrency(methodFee)}
          </small>
        )}
      </Button>
    )

    if (!disabledReason) return button
    return (
      <TooltipProvider key={method.type}>
        <Tooltip>
          <TooltipTrigger render={button} />
          <TooltipContent>{disabledReason}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }

  return (
    <section
      className='wallet-sketch-operation'
      aria-label={t('Account Topup')}
    >
      <header className='wallet-sketch-operation-head'>
        <div className='wallet-sketch-operation-name'>
          <span className='wallet-sketch-icon'>
            <WalletCards className='size-4' />
          </span>
          <span>
            <strong>{t('Account Topup')}</strong>
            <small>{t('Top up Credits or use a redemption code.')}</small>
          </span>
        </div>
        <div
          className='wallet-sketch-segment'
          role='tablist'
          aria-label={t('Wallet operation')}
        >
          <button
            type='button'
            role='tab'
            aria-selected={operation === 'topup'}
            onClick={() => setOperation('topup')}
          >
            {t('Topup Amount')}
          </button>
          <button
            type='button'
            role='tab'
            aria-selected={operation === 'redeem'}
            onClick={() => setOperation('redeem')}
          >
            {t('Redemption Code')}
          </button>
        </div>
      </header>

      {operation === 'topup' ? (
        <div className='wallet-sketch-body'>
          <div className='wallet-sketch-recharge-grid'>
            <div className='wallet-sketch-recharge-main'>
              <div className='wallet-sketch-amount-head'>
                <Label className='wallet-sketch-label'>
                  {t('Select topup amount')}
                </Label>
              </div>
              {props.loading && (
                <div className='wallet-sketch-amount-grid'>
                  {Array.from({ length: 8 }, (_, index) => (
                    <Skeleton key={index} className='h-[72px]' />
                  ))}
                </div>
              )}
              {!props.loading && props.presetAmounts.length > 0 && (
                <div
                  className='wallet-sketch-amount-grid'
                  role='group'
                  aria-label={t('Topup Amount')}
                >
                  {props.presetAmounts.map((preset) => {
                    const discount = props.autoUSDExchangeRateEnabled
                      ? 1
                      : preset.discount ||
                        props.topupInfo?.discount?.[preset.value] ||
                        1
                    const gift = props.autoUSDExchangeRateEnabled
                      ? 0
                      : topupAmountToCredits(
                          Number(props.topupInfo?.gift?.[preset.value] || 0)
                        )
                    const pricing = calculatePresetPricing(
                      preset.value,
                      props.priceRatio ?? 1,
                      discount,
                      props.usdExchangeRate ?? 1,
                      props.topupInfo?.discounted_price?.[preset.value],
                      props.autoUSDExchangeRateEnabled ? 1 : topupGroupRatio
                    )
                    const credits = topupAmountToCredits(preset.value) + gift
                    return (
                      <button
                        key={preset.value}
                        type='button'
                        className='wallet-sketch-amount'
                        aria-label={`${formatLocalCurrencyAmount(pricing.displayValue, { digitsLarge: 2, digitsSmall: 2, abbreviate: false })} ${t('Topup Amount')}`}
                        data-active={props.selectedPreset === preset.value}
                        aria-pressed={props.selectedPreset === preset.value}
                        onClick={() => props.onSelectPreset(preset)}
                      >
                        <span className='wallet-sketch-amount-line'>
                          <strong>
                            {formatLocalCurrencyAmount(pricing.displayValue, {
                              digitsLarge: 2,
                              digitsSmall: 2,
                              abbreviate: false,
                            })}
                          </strong>
                          <small>
                            <span className='wallet-credits-value'>
                              {formatCredits(credits)}
                            </span>{' '}
                            <span className='wallet-credits-label'>
                              {t('Credits')}
                            </span>
                          </small>
                        </span>
                        <span className='wallet-sketch-amount-footer'>
                          <span>
                            {pricing.hasDiscount && pricing.savedAmount > 0
                              ? t('Save {{amount}}', {
                                  amount: formatCurrency(pricing.savedAmount),
                                })
                              : t('Pay as you go')}
                          </span>
                          {gift > 0 && (
                            <span>
                              {t('Gift')} {formatCredits(gift)} {t('Credits')}
                            </span>
                          )}
                        </span>
                        <span className='wallet-sketch-amount-check'>
                          {props.selectedPreset === preset.value && (
                            <Check aria-hidden='true' />
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
              {!props.loading && props.presetAmounts.length === 0 && (
                <p className='wallet-sketch-empty'>
                  {t('No preset topup amounts configured')}
                </p>
              )}

              <div className='wallet-sketch-payment-row'>
                <div className='wallet-sketch-custom-amount'>
                  <Label
                    htmlFor='wallet-custom-amount'
                    className='wallet-sketch-label'
                  >
                    {t('Other amount')}
                  </Label>
                  <Input
                    id='wallet-custom-amount'
                    type='number'
                    min={getMinTopupAmount(props.topupInfo)}
                    value={localAmount}
                    placeholder={t('Minimum {{amount}}', {
                      amount: getMinTopupAmount(props.topupInfo),
                    })}
                    onChange={(event) => updateAmount(event.target.value)}
                    aria-label={t('Custom Amount')}
                  />
                </div>
                <div className='wallet-sketch-payment-picker'>
                  <Label className='wallet-sketch-label'>
                    {t('Payment Method')}
                  </Label>
                  {hasOnlineTopup && hasStandardMethods ? (
                    <div className='wallet-sketch-methods'>
                      {props.topupInfo?.pay_methods.map((method) => {
                        const minimum = Math.max(
                          method.min_topup || 0,
                          getMinTopupAmount(props.topupInfo)
                        )
                        const disabledReason =
                          minimum > props.topupAmount
                            ? t('Minimum topup amount: {{amount}}', {
                                amount: minimum,
                              })
                            : undefined
                        const base = Math.max(
                          props.paymentAmount - props.processingFee,
                          0
                        )
                        const fee = getProcessingFeeForAmount(
                          base,
                          method.type,
                          props.topupInfo
                        )
                        return paymentButton(
                          method,
                          fee,
                          Boolean(disabledReason),
                          disabledReason
                        )
                      })}
                    </div>
                  ) : null}
                  {props.enableWaffoTopup &&
                    hasWaffoMethods &&
                    props.onWaffoMethodSelect && (
                      <div className='wallet-sketch-methods'>
                        {props.waffoPayMethods?.map((method, index) => {
                          const key = `waffo-${index}`
                          const disabled =
                            (props.waffoMinTopup || 0) > props.topupAmount
                          let methodIcon = getPaymentIcon('waffo')
                          if (method.icon) {
                            methodIcon = <img src={method.icon} alt='' />
                          }
                          if (props.paymentLoading === key) {
                            methodIcon = (
                              <Loader2 className='size-4 animate-spin' />
                            )
                          }
                          return (
                            <Button
                              key={key}
                              type='button'
                              variant='outline'
                              className='wallet-sketch-method'
                              disabled={
                                disabled || Boolean(props.paymentLoading)
                              }
                              onClick={() =>
                                props.onWaffoMethodSelect?.(method, index)
                              }
                            >
                              {methodIcon}
                              <span className='wallet-sketch-method-copy'>
                                <span title={method.name}>{method.name}</span>
                                {disabled && (
                                  <small>
                                    {t('Minimum:')} {props.waffoMinTopup}
                                  </small>
                                )}
                              </span>
                            </Button>
                          )
                        })}
                      </div>
                    )}
                  {!hasOnlineTopup && !props.enableCreemTopup && (
                    <p className='wallet-sketch-empty'>
                      {t(
                        'Online topup is not enabled. Please use redemption code or contact administrator.'
                      )}
                    </p>
                  )}
                </div>
              </div>
              {props.enableCreemTopup &&
              props.creemProducts?.length &&
              props.onCreemProductSelect ? (
                <div className='wallet-sketch-creem'>
                  <Label className='wallet-sketch-label'>
                    {t('Creem Payment')}
                  </Label>
                  <CreemProductsSection
                    products={props.creemProducts}
                    onProductSelect={props.onCreemProductSelect}
                  />
                </div>
              ) : null}
            </div>

            <aside className='wallet-sketch-payment-guide'>
              <CreditCard className='size-5' aria-hidden='true' />
              <strong>{t('Payment guide')}</strong>
              <p>{t('Choose an amount and payment method')}</p>
              <div className='wallet-sketch-guide-item'>
                <span>01</span>
                <div>
                  <b>{t('Give it a moment')}</b>
                  <p>
                    {t(
                      'Your payment may take a moment to go through. If you have already paid, just sit tight. There is no need to pay again.'
                    )}
                  </p>
                </div>
              </div>
              <div className='wallet-sketch-guide-item'>
                <span>02</span>
                <div>
                  <b>{t('Need a hand?')}</b>
                  <p>
                    {t(
                      'Keep your order number and payment receipt handy. Reach out to our support team and we will help you sort it out.'
                    )}
                  </p>
                </div>
              </div>
              {props.topupInfo?.affiliate_enabled !== false && (
                <div className='wallet-sketch-referral'>
                  <div>
                    <strong>{t('Referral Plan')}</strong>
                    <ArrowUpRight className='size-4' />
                  </div>
                  <p>{t('Invite friends and explore referral rewards.')}</p>
                  <Button
                    tone='violet'
                    type='button'
                    variant='outline'
                    render={<a href={localizedNavigationHref('/affiliate')} />}
                  >
                    {t('Go to Referral Plan')}
                    <ArrowUpRight className='size-4' />
                  </Button>
                </div>
              )}
            </aside>
          </div>
        </div>
      ) : (
        <div className='wallet-sketch-body'>
          {redemptionEnabled ? (
            <div className='wallet-sketch-redemption-grid'>
              <div className='wallet-sketch-redemption-main'>
                <span className='wallet-sketch-overline'>REDEEM</span>
                <h3>{t('Redeem to balance')}</h3>
                <p>
                  {t(
                    'Preview code benefits and usage conditions before redeeming.'
                  )}
                </p>
                <Label
                  htmlFor='wallet-redemption-code'
                  className='wallet-sketch-label'
                >
                  {t('Redemption Code')}
                </Label>
                <div className='wallet-sketch-redemption-entry'>
                  <Input
                    id='wallet-redemption-code'
                    value={props.redemptionCode}
                    maxLength={80}
                    autoComplete='off'
                    placeholder={t('Enter your redemption code')}
                    onChange={(event) =>
                      props.onRedemptionCodeChange(event.target.value)
                    }
                  />
                  <Button
                    type='button'
                    disabled={
                      props.redeeming ||
                      previewingRedemption ||
                      !props.redemptionCode.trim()
                    }
                    onClick={previewRedemption}
                  >
                    {previewingRedemption && (
                      <Loader2 className='size-4 animate-spin' />
                    )}
                    {t('Preview')}
                  </Button>
                </div>
                {props.topupLink && (
                  <a
                    className='wallet-sketch-code-link'
                    href={props.topupLink}
                    target='_blank'
                    rel='noreferrer'
                  >
                    {t('Need a redemption code?')} {t('Get one here')}{' '}
                    <ExternalLink className='size-3.5' />
                  </a>
                )}
                {redemptionPreview &&
                  previewCode === props.redemptionCode.trim() && (
                    <div
                      aria-live='polite'
                      className={cn(
                        'wallet-sketch-redemption-result',
                        redemptionPreview.eligible
                          ? 'is-eligible'
                          : 'is-ineligible'
                      )}
                    >
                      <div className='wallet-sketch-redemption-status'>
                        <i
                          className='wallet-sketch-redemption-dot'
                          aria-hidden='true'
                        />
                        <strong>
                          {redemptionPreview.eligible
                            ? t('Eligible to redeem')
                            : t('Not eligible to redeem')}
                        </strong>
                        <span>
                          {redemptionPreview.eligible
                            ? t(
                                'Eligible to redeem. You will receive {{amount}}.',
                                {
                                  amount: `${formatCredits(redemptionPreview.quota)} ${t('Credits')}`,
                                }
                              )
                            : t(
                                redemptionPreview.reason ??
                                  'Please check the code requirements'
                              )}
                        </span>
                      </div>
                      <dl>
                        <div>
                          <dt>{t('Credits')}</dt>
                          <dd>
                            {formatCredits(redemptionPreview.quota)}{' '}
                            {t('Credits')}
                          </dd>
                        </div>
                        <div>
                          <dt>{t('Redemption type')}</dt>
                          <dd>
                            {redemptionPreview.campaign
                              ? redemptionCampaignLabel(
                                  redemptionPreview.campaign,
                                  t
                                )
                              : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt>{t('Expires')}</dt>
                          <dd>
                            {redemptionPreview.expires_at
                              ? formatTimestampToDate(
                                  redemptionPreview.expires_at
                                )
                              : t('Never')}
                          </dd>
                        </div>
                      </dl>
                      <div className='wallet-sketch-redemption-code'>
                        {t('Redemption Code')}
                        <code>
                          {previewCode.length > 4
                            ? previewCode.slice(0, 4)
                            : ''}
                          ••••••••
                        </code>
                      </div>
                      {redemptionPreview.starts_at > 0 && (
                        <p>
                          {t('Start time')}:{' '}
                          {formatTimestampToDate(redemptionPreview.starts_at)}
                        </p>
                      )}
                      <Button
                        type='button'
                        disabled={
                          props.redeeming ||
                          previewingRedemption ||
                          !redemptionPreview.eligible
                        }
                        onClick={props.onRedeem}
                        className='wallet-sketch-redemption-confirm'
                      >
                        {props.redeeming && (
                          <Loader2 className='size-4 animate-spin' />
                        )}
                        {t('Redeem')}
                      </Button>
                    </div>
                  )}
                {redemptionPreviewError && (
                  <div
                    role='alert'
                    className='wallet-sketch-redemption-result is-ineligible'
                  >
                    <strong>{t('Not eligible to redeem')}</strong>
                    <p>{t(redemptionPreviewError)}</p>
                  </div>
                )}
              </div>
              <aside className='wallet-redemption-rules'>
                <div className='wallet-sketch-redemption-mark'>
                  <Ticket className='size-5' aria-hidden='true' />
                </div>
                <h4>{t('Review code benefits')}</h4>
                <p>
                  {t('Code type, balance, expiry and claim limits may vary.')}
                </p>
                <ul>
                  <li>
                    <Check aria-hidden='true' />
                    <span>{t('Preview the code balance and campaign')}</span>
                  </li>
                  <li>
                    <Check aria-hidden='true' />
                    <span>{t('Check expiry and usage restrictions')}</span>
                  </li>
                  <li>
                    <Check aria-hidden='true' />
                    <span>
                      {t('Find redeemed Credits in your wallet history')}
                    </span>
                  </li>
                </ul>
                <p className='wallet-sketch-redemption-help'>
                  {t(
                    'Having trouble with a code or eligibility? Contact your administrator for help.'
                  )}
                </p>
              </aside>
            </div>
          ) : (
            <p className='wallet-sketch-empty'>
              {t(
                'Redemption codes are disabled until the administrator confirms compliance terms.'
              )}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
