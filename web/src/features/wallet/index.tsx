import { CalendarDays, Receipt, WalletCards } from 'lucide-react'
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
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import '@/styles/wallet.css'
import '@/styles/wallet-theme.css'
import { useBalanceProfile } from '@/components/balance-notice/use-balance-profile'
import { Main } from '@/components/layout/components/main'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'

import { BillingHistoryDialog } from './components/dialogs/billing-history-dialog'
import { CreemConfirmDialog } from './components/dialogs/creem-confirm-dialog'
import { PaymentConfirmDialog } from './components/dialogs/payment-confirm-dialog'
import { TransferDialog } from './components/dialogs/transfer-dialog'
import { RechargeFormCard } from './components/recharge-form-card'
import { SubscriptionPlansCard } from './components/subscription-plans-card'
import { WalletAdminIncome } from './components/wallet-admin-income'
import { WalletStatsCard } from './components/wallet-stats-card'
import { PAYMENT_TYPES } from './constants'
import {
  useTopupInfo,
  usePayment,
  useAffiliate,
  useRedemption,
  useCreemPayment,
  useWaffoPayment,
  useWaffoPancakePayment,
} from './hooks'
import { WALLET_CONTENT_FRAME_CLASS } from './layout'
import {
  getDefaultPaymentType,
  topupAmountToCredits,
  getMinTopupAmount,
  dispatchSelectedPayment,
  estimateProcessingFeeFromTotal,
} from './lib'
import { loadWalletTailwind } from './lib/wallet-tailwind'
import type {
  PaymentMethod,
  PresetAmount,
  CreemProduct,
  WaffoPayMethod,
} from './types'

type WalletTab = 'recharge' | 'billing' | 'subscription'

interface WalletProps {
  initialShowHistory?: boolean
}

export function Wallet(props: WalletProps) {
  const { t, i18n } = useTranslation()
  useEffect(loadWalletTailwind, [])
  const {
    data: user = null,
    isLoading: userLoading,
    refetch: refreshProfile,
  } = useBalanceProfile(true)
  const [topupAmount, setTopupAmount] = useState(0)
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null)
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<PaymentMethod>()
  const [selectedWaffoMethodIndex, setSelectedWaffoMethodIndex] = useState<
    number | null
  >(null)
  const [paymentLoading, setPaymentLoading] = useState<string | null>(null)
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false)
  const [transferDialogOpen, setTransferDialogOpen] = useState(false)
  const [walletTab, setWalletTab] = useState<WalletTab>('recharge')
  const [subscriptionAvailable, setSubscriptionAvailable] = useState<
    boolean | null
  >(null)
  const [redemptionCode, setRedemptionCode] = useState('')
  const [creemDialogOpen, setCreemDialogOpen] = useState(false)
  const [selectedCreemProduct, setSelectedCreemProduct] =
    useState<CreemProduct | null>(null)
  const [restrictionMessage, setRestrictionMessage] = useState('')

  const { status } = useStatus()
  const { currency } = useSystemConfig()
  const { topupInfo, presetAmounts, loading: topupLoading } = useTopupInfo()

  const automaticExchangeRate = useMemo(() => {
    const statusRate = Number(status?.usd_exchange_rate)
    if (Number.isFinite(statusRate) && statusRate > 0) {
      return statusRate
    }
    const configuredRate = Number(currency?.usdExchangeRate)
    return Number.isFinite(configuredRate) && configuredRate > 0
      ? configuredRate
      : 1
  }, [currency?.usdExchangeRate, status?.usd_exchange_rate])
  const autoUSDExchangeRateEnabled =
    topupInfo?.auto_usd_exchange_rate_enabled === true

  // Quota amounts stay in the selected display currency. Payment amounts use
  // the realtime USD/CNY rate when automatic exchange is enabled.
  const effectiveUsdExchangeRate = useMemo(() => {
    if (currency?.quotaDisplayType === 'USD') return 1
    return autoUSDExchangeRateEnabled
      ? automaticExchangeRate
      : currency?.usdExchangeRate || 1
  }, [
    automaticExchangeRate,
    autoUSDExchangeRateEnabled,
    currency?.quotaDisplayType,
    currency?.usdExchangeRate,
  ])
  const {
    amount: paymentAmount,
    calculating,
    processing,
    calculatePaymentAmount,
    processPayment,
  } = usePayment()
  const { transferQuota, transferring } = useAffiliate()
  const { redeeming, redeemCode } = useRedemption()
  const { processing: creemProcessing, processCreemPayment } = useCreemPayment()
  const { processing: waffoProcessing, processWaffoPayment } = useWaffoPayment()
  const { processing: pancakeProcessing, processWaffoPancakePayment } =
    useWaffoPancakePayment()

  const fetchUser = useCallback(async () => {
    await refreshProfile({ cancelRefetch: false })
  }, [refreshProfile])

  useEffect(() => {
    if (props.initialShowHistory) {
      setWalletTab('billing')
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname
      )
    }
  }, [props.initialShowHistory])

  // Wallet tab is addressable via the URL hash so both tabs can be linked
  // and the browser's back/forward buttons keep working.
  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash
      if (hash === '#subscription') {
        setWalletTab('subscription')
      } else if (hash === '#billing' || hash === '#records') {
        setWalletTab('billing')
      } else {
        setWalletTab('recharge')
      }
    }
    applyHash()
    window.addEventListener('hashchange', applyHash)
    return () => window.removeEventListener('hashchange', applyHash)
  }, [])

  const selectWalletTab = (tab: WalletTab) => {
    setWalletTab(tab)
    const nextHash = `#${tab}`
    if (window.location.hash !== nextHash) {
      window.history.replaceState(window.history.state, '', nextHash)
    }
  }

  useEffect(() => {
    if (subscriptionAvailable !== false || walletTab !== 'subscription') return
    setWalletTab('recharge')
    window.history.replaceState(window.history.state, '', '#recharge')
  }, [subscriptionAvailable, walletTab])

  const pendingScrollRef = useRef(false)

  const scrollToRecharge = () => {
    setWalletTab('recharge')
    const nextHash = '#recharge'
    if (window.location.hash !== nextHash) {
      window.history.replaceState(window.history.state, '', nextHash)
    }
    const section = document.querySelector('#wallet-recharge-section')
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    // Section is not mounted yet when switching away from the billing tab;
    // scroll once React commits it.
    pendingScrollRef.current = true
  }

  useEffect(() => {
    if (walletTab !== 'recharge' || !pendingScrollRef.current) return
    pendingScrollRef.current = false
    document
      .querySelector('#wallet-recharge-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [walletTab])

  // Initialize topup amount when topup info is loaded
  const topupAmountInitializedRef = useRef(false)
  useEffect(() => {
    if (topupInfo && !topupAmountInitializedRef.current) {
      topupAmountInitializedRef.current = true
      const minTopup = getMinTopupAmount(topupInfo, topupInfo.pay_methods?.[0])
      setTopupAmount(minTopup)

      // Calculate initial payment amount with default payment type
      const defaultPaymentType = getDefaultPaymentType(topupInfo)
      calculatePaymentAmount(minTopup, defaultPaymentType)
    }
  }, [topupInfo, calculatePaymentAmount])

  // Get current payment type (selected or default)
  const getCurrentPaymentType = useCallback(() => {
    return selectedPaymentMethod?.type || getDefaultPaymentType(topupInfo)
  }, [selectedPaymentMethod, topupInfo])
  const currentPaymentType = getCurrentPaymentType()

  const processingFee = useMemo(
    () =>
      estimateProcessingFeeFromTotal(
        paymentAmount,
        currentPaymentType,
        topupInfo
      ),
    [currentPaymentType, paymentAmount, topupInfo]
  )
  const bonusCredits = autoUSDExchangeRateEnabled
    ? 0
    : topupAmountToCredits(Number(topupInfo?.gift?.[topupAmount] ?? 0))
  const estimatedCredits = topupAmountToCredits(topupAmount) + bonusCredits

  // Handle preset selection
  const handleSelectPreset = (preset: PresetAmount) => {
    setTopupAmount(preset.value)
    setSelectedPreset(preset.value)
    calculatePaymentAmount(preset.value, getCurrentPaymentType())
  }

  // Handle topup amount change
  const handleTopupAmountChange = (amount: number) => {
    setTopupAmount(amount)
    setSelectedPreset(null)
    calculatePaymentAmount(amount, getCurrentPaymentType())
  }

  // Handle payment method selection
  const handlePaymentMethodSelect = async (method: PaymentMethod) => {
    setSelectedPaymentMethod(method)
    setSelectedWaffoMethodIndex(null)
    if (showPaymentRestriction(method.type)) return
    setPaymentLoading(method.type)

    try {
      // Validate minimum topup
      const minTopup = getMinTopupAmount(topupInfo, method)
      if (topupAmount < minTopup) {
        return
      }

      // Only open the confirmation dialog once a real amount came back: a
      // failed calculation returns 0, and confirming a 0 payment would be
      // misleading.
      const calculated = await calculatePaymentAmount(topupAmount, method.type)
      if (!calculated || calculated <= 0) {
        toast.error(
          t('Unable to calculate the payment amount. Please try again.')
        )
        return
      }
      setConfirmDialogOpen(true)
    } finally {
      setPaymentLoading(null)
    }
  }

  const showPaymentRestriction = (methodType: string) => {
    const restriction = topupInfo?.payment_restrictions?.[methodType]
    if (restriction) {
      const language = (i18n.language || '').toLowerCase()
      const message = language.startsWith('zh')
        ? restriction.zh || restriction.en
        : restriction.en || restriction.zh
      setRestrictionMessage(
        message || t('This payment method is unavailable for your account.')
      )
      return true
    }
    return false
  }

  // Handle payment confirmation
  const handlePaymentConfirm = async () => {
    if (!selectedPaymentMethod) return

    const success = await dispatchSelectedPayment(
      selectedPaymentMethod,
      topupAmount,
      selectedWaffoMethodIndex,
      {
        regular: processPayment,
        waffo: processWaffoPayment,
        waffoPancake: processWaffoPancakePayment,
      }
    )

    if (success) {
      setConfirmDialogOpen(false)
    }
  }

  // Handle redemption
  const handleRedeem = async () => {
    if (!redemptionCode) return

    const success = await redeemCode(redemptionCode)
    if (success) {
      setRedemptionCode('')
      await fetchUser()
    }
  }

  // Handle transfer
  const handleTransfer = async (amount: number) => {
    const success = await transferQuota(amount)
    if (success) {
      await fetchUser()
    }
    return success
  }

  // Handle Creem product selection
  const handleCreemProductSelect = (product: CreemProduct) => {
    if (showPaymentRestriction('creem')) return
    setSelectedCreemProduct(product)
    setCreemDialogOpen(true)
  }

  // Handle Creem payment confirmation
  const handleCreemConfirm = async () => {
    if (!selectedCreemProduct) return

    const success = await processCreemPayment(selectedCreemProduct.productId)
    if (success) {
      setCreemDialogOpen(false)
      setSelectedCreemProduct(null)
    }
  }

  const handleWaffoMethodSelect = async (
    method: WaffoPayMethod,
    index: number
  ) => {
    if (showPaymentRestriction(PAYMENT_TYPES.WAFFO)) return
    if (topupAmount < (topupInfo?.waffo_min_topup ?? 0)) return
    const loadingKey = `waffo-${index}`
    setSelectedPaymentMethod({
      name: method.name,
      type: PAYMENT_TYPES.WAFFO,
      icon: method.icon,
    })
    setSelectedWaffoMethodIndex(index)
    setPaymentLoading(loadingKey)

    try {
      const calculated = await calculatePaymentAmount(
        topupAmount,
        PAYMENT_TYPES.WAFFO
      )
      if (!calculated || calculated <= 0) {
        toast.error(
          t('Unable to calculate the payment amount. Please try again.')
        )
        return
      }
      setConfirmDialogOpen(true)
    } finally {
      setPaymentLoading(null)
    }
  }

  return (
    <>
      <Main id='wallet-cdn-scope'>
        <div className='wallet-scroll wallet-tw-min-h-0 wallet-tw-flex-1 wallet-tw-overflow-y-auto wallet-tw-px-3 wallet-tw-pb-3 sm:wallet-tw-px-5 sm:wallet-tw-pb-5'>
          <div className={WALLET_CONTENT_FRAME_CLASS}>
            <header className='wallet-page-heading wallet-tw-pt-3 wallet-tw-pb-3 sm:wallet-tw-pt-5 sm:wallet-tw-pb-4'>
              <h2 className='wallet-tw-text-xl wallet-tw-font-semibold wallet-tw-tracking-tight sm:wallet-tw-text-[23px]'>
                <WalletCards className='size-5 shrink-0' aria-hidden='true' />
                {t('Wallet')}
              </h2>
            </header>
            <div className='wallet-page wallet-tw-flex wallet-tw-w-full wallet-tw-flex-col'>
              <WalletStatsCard
                user={user}
                loading={userLoading}
                onRecharge={scrollToRecharge}
                onHistory={() => selectWalletTab('billing')}
              />
              <div
                className='wallet-sketch-main-tabs'
                data-subscription={subscriptionAvailable === true}
                role='tablist'
                aria-label={t('Wallet')}
                onKeyDown={(event) => {
                  const tabs: WalletTab[] = ['recharge', 'billing']
                  if (subscriptionAvailable) tabs.push('subscription')
                  const index = tabs.indexOf(walletTab)
                  let next = index
                  if (event.key === 'ArrowRight') {
                    next = (index + 1) % tabs.length
                  } else if (event.key === 'ArrowLeft') {
                    next = (index + tabs.length - 1) % tabs.length
                  } else if (event.key === 'Home') {
                    next = 0
                  } else if (event.key === 'End') {
                    next = tabs.length - 1
                  } else {
                    return
                  }
                  event.preventDefault()
                  selectWalletTab(tabs[next])
                  document
                    .querySelector<HTMLElement>(`#wallet-tab-${tabs[next]}`)
                    ?.focus()
                }}
              >
                <button
                  id='wallet-tab-recharge'
                  aria-controls='wallet-recharge-section'
                  tabIndex={walletTab === 'recharge' ? 0 : -1}
                  type='button'
                  role='tab'
                  aria-selected={walletTab === 'recharge'}
                  onClick={() => selectWalletTab('recharge')}
                >
                  <WalletCards aria-hidden='true' />
                  <span>{t('Topup')}</span>
                </button>
                <button
                  id='wallet-tab-billing'
                  aria-controls='wallet-billing-section'
                  tabIndex={walletTab === 'billing' ? 0 : -1}
                  type='button'
                  role='tab'
                  aria-selected={walletTab === 'billing'}
                  onClick={() => selectWalletTab('billing')}
                >
                  <Receipt aria-hidden='true' />
                  <span>{t('Wallet bills')}</span>
                </button>
                {subscriptionAvailable && (
                  <button
                    id='wallet-tab-subscription'
                    type='button'
                    role='tab'
                    aria-controls='wallet-subscription-section'
                    tabIndex={walletTab === 'subscription' ? 0 : -1}
                    aria-selected={walletTab === 'subscription'}
                    onClick={() => selectWalletTab('subscription')}
                  >
                    <CalendarDays aria-hidden='true' />
                    <span>{t('Subscription')}</span>
                  </button>
                )}
              </div>
              {walletTab === 'recharge' && (
                <div
                  id='wallet-recharge-section'
                  role='tabpanel'
                  aria-labelledby='wallet-tab-recharge'
                  className='wallet-add-funds scroll-mt-4'
                >
                  <RechargeFormCard
                    topupInfo={topupInfo}
                    presetAmounts={presetAmounts}
                    selectedPreset={selectedPreset}
                    onSelectPreset={handleSelectPreset}
                    topupAmount={topupAmount}
                    onTopupAmountChange={handleTopupAmountChange}
                    paymentAmount={paymentAmount}
                    processingFee={processingFee}
                    paymentMethodType={currentPaymentType}
                    calculating={calculating}
                    onPaymentMethodSelect={handlePaymentMethodSelect}
                    paymentLoading={paymentLoading}
                    redemptionCode={redemptionCode}
                    onRedemptionCodeChange={setRedemptionCode}
                    onRedeem={handleRedeem}
                    redeeming={redeeming}
                    topupLink={topupInfo?.topup_link}
                    loading={topupLoading}
                    priceRatio={
                      autoUSDExchangeRateEnabled
                        ? automaticExchangeRate
                        : (status?.price as number) || 1
                    }
                    usdExchangeRate={effectiveUsdExchangeRate}
                    autoUSDExchangeRateEnabled={autoUSDExchangeRateEnabled}
                    creemProducts={topupInfo?.creem_products}
                    enableCreemTopup={topupInfo?.enable_creem_topup}
                    onCreemProductSelect={handleCreemProductSelect}
                    enableWaffoTopup={topupInfo?.enable_waffo_topup}
                    waffoPayMethods={topupInfo?.waffo_pay_methods}
                    waffoMinTopup={topupInfo?.waffo_min_topup}
                    onWaffoMethodSelect={handleWaffoMethodSelect}
                    enableWaffoPancakeTopup={
                      topupInfo?.enable_waffo_pancake_topup
                    }
                  />
                </div>
              )}
              {walletTab === 'billing' && (
                <div
                  id='wallet-billing-section'
                  role='tabpanel'
                  aria-labelledby='wallet-tab-billing'
                  className='flex flex-col gap-5'
                >
                  <WalletAdminIncome />
                  <BillingHistoryDialog
                    embedded
                    showAdminStats={false}
                    open={walletTab === 'billing'}
                    onOpenChange={() => setWalletTab('recharge')}
                  />
                </div>
              )}
              <div
                id='wallet-subscription-section'
                role='tabpanel'
                hidden={
                  walletTab !== 'subscription' ||
                  subscriptionAvailable === false
                }
                aria-labelledby='wallet-tab-subscription'
              >
                <SubscriptionPlansCard
                  topupInfo={topupInfo}
                  userQuota={user?.quota}
                  onPurchaseSuccess={fetchUser}
                  onAvailabilityChange={setSubscriptionAvailable}
                />
              </div>
            </div>
          </div>
        </div>
      </Main>

      <PaymentConfirmDialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}
        onConfirm={handlePaymentConfirm}
        topupAmount={
          topupAmount *
          (autoUSDExchangeRateEnabled
            ? automaticExchangeRate
            : Number(status?.price) || 1)
        }
        paymentAmount={paymentAmount}
        processingFee={processingFee}
        estimatedCredits={estimatedCredits}
        bonusCredits={bonusCredits}
        paymentMethod={selectedPaymentMethod}
        calculating={calculating}
        processing={processing || waffoProcessing || pancakeProcessing}
      />

      <AlertDialog
        open={Boolean(restrictionMessage)}
        onOpenChange={(open) => !open && setRestrictionMessage('')}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Payment method unavailable')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {restrictionMessage}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setRestrictionMessage('')}>
              {t('OK')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TransferDialog
        open={transferDialogOpen}
        onOpenChange={setTransferDialogOpen}
        onConfirm={handleTransfer}
        availableQuota={user?.aff_quota ?? 0}
        transferring={transferring}
      />

      <CreemConfirmDialog
        open={creemDialogOpen}
        onOpenChange={setCreemDialogOpen}
        onConfirm={handleCreemConfirm}
        product={selectedCreemProduct}
        processing={creemProcessing}
      />
    </>
  )
}
