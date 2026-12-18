import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation } from '@tanstack/react-router'
import { Clock3, Gift, Sparkles, UserRound, UsersRound, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { getUserAvatarUrl } from '@/lib/avatar'
import { formatRedPacketQuota } from '@/lib/format'
import { useAuthStore } from '@/stores/auth-store'

import { claimRedPacket, getActiveRedPackets } from './api'
import { playRedPacketClaimSound } from './red-packet-sound'
import { RedPacketTemplate4 } from './red-packet-template4'
import { RedPacketTemplate56 } from './red-packet-template56'
import { getLocalizedRedPacketText, type RedPacket } from './types'

function formatEndTime(timestamp: number) {
  return new Date(timestamp * 1000).toLocaleString()
}

export function RedPacketPopup() {
  const { t, i18n } = useTranslation()
  const pathname = useLocation({ select: (location) => location.pathname })
  const user = useAuthStore((state) => state.auth.user)
  const queryClient = useQueryClient()
  const dismissedIds = useRef(new Set<number>())
  const [open, setOpen] = useState(false)
  const [selectedPacket, setSelectedPacket] = useState<RedPacket | null>(null)
  const [claimedAmount, setClaimedAmount] = useState<number | null>(null)
  const [claimedAt, setClaimedAt] = useState<number | null>(null)
  const [isClaiming, setIsClaiming] = useState(false)
  const claimRevealTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeQuery = useQuery({
    queryKey: ['red-packets', 'active'],
    queryFn: () => getActiveRedPackets(),
    enabled: Boolean(user) && !pathname.startsWith('/red-packets'),
    staleTime: Infinity,
  })
  const packets = useMemo(
    () => (Array.isArray(activeQuery.data?.data) ? activeQuery.data.data : []),
    [activeQuery.data]
  )

  useEffect(() => {
    if (pathname.startsWith('/red-packets')) {
      setOpen(false)
      setSelectedPacket(null)
      setClaimedAmount(null)
      setClaimedAt(null)
    }
  }, [pathname])

  useEffect(() => {
    return () => {
      if (claimRevealTimer.current) clearTimeout(claimRevealTimer.current)
    }
  }, [])

  useEffect(() => {
    if (
      selectedPacket &&
      !isClaiming &&
      claimedAmount === null &&
      activeQuery.isSuccess &&
      !packets.some((item) => item.id === selectedPacket.id)
    ) {
      setOpen(false)
      setSelectedPacket(null)
      return
    }
    if (open || selectedPacket || claimedAmount !== null) return
    const nextPacket = packets.find(
      (item) => item.eligible !== false && !dismissedIds.current.has(item.id)
    )
    if (nextPacket) {
      setSelectedPacket(nextPacket)
      setOpen(true)
    }
  }, [
    activeQuery.isSuccess,
    claimedAmount,
    isClaiming,
    open,
    packets,
    selectedPacket,
  ])

  const claimMutation = useMutation({
    mutationFn: claimRedPacket,
    onSuccess: (response) => {
      if (!response.success) {
        setIsClaiming(false)
        toast.error(t('Claim failed'))
        return
      }
      setClaimedAmount(response.data.quota)
      setClaimedAt(response.data.claimed_at)
      if (claimRevealTimer.current) clearTimeout(claimRevealTimer.current)
      let revealDelay = 0
      if (selectedPacket?.template === 6) {
        revealDelay = 1200
      } else if (selectedPacket?.template === 5) {
        revealDelay = 900
      } else if (selectedPacket?.template === 4) {
        revealDelay = 800
      }
      if (revealDelay > 0) {
        claimRevealTimer.current = setTimeout(() => {
          setIsClaiming(false)
          claimRevealTimer.current = null
        }, revealDelay)
      } else {
        setIsClaiming(false)
      }
      setSelectedPacket((packet) =>
        packet
          ? {
              ...packet,
              remaining_count: Math.max(0, packet.remaining_count - 1),
              remaining_quota: Math.max(
                0,
                packet.remaining_quota - response.data.quota
              ),
            }
          : packet
      )
      void queryClient.invalidateQueries({ queryKey: ['red-packets'] })
    },
    onError: () => {
      setIsClaiming(false)
      toast.error(t('Claim failed'))
    },
  })

  const dismiss = () => {
    if (selectedPacket) dismissedIds.current.add(selectedPacket.id)
    if (claimRevealTimer.current) {
      clearTimeout(claimRevealTimer.current)
      claimRevealTimer.current = null
    }
    setIsClaiming(false)
    setClaimedAmount(null)
    setClaimedAt(null)
    setSelectedPacket(null)
    setOpen(false)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      dismiss()
      return
    }
    setOpen(true)
  }

  const handleClaim = () => {
    if (claimMutation.isPending || !selectedPacket) return
    setIsClaiming(true)
    playRedPacketClaimSound()
    claimMutation.mutate(selectedPacket.id)
  }

  if (pathname.startsWith('/red-packets') || !selectedPacket) return null

  const usesRevealAnimation =
    selectedPacket.template === 4 ||
    selectedPacket.template === 5 ||
    selectedPacket.template === 6
  const hasClaimed =
    claimedAmount !== null && (!usesRevealAnimation || !isClaiming)
  const claimMotion = isClaiming ? 'red-packet-claim-motion' : ''
  const senderName = selectedPacket.sender_name || t('Admin')
  const senderAvatarUrl = getUserAvatarUrl(selectedPacket.created_by)
  const displayTitle = getLocalizedRedPacketText(
    selectedPacket.title_i18n,
    selectedPacket.title,
    i18n.resolvedLanguage || i18n.language
  )
  const displayDescription = getLocalizedRedPacketText(
    selectedPacket.description_i18n,
    selectedPacket.description,
    i18n.resolvedLanguage || i18n.language
  )
  const displayPacket = {
    ...selectedPacket,
    title: displayTitle,
    description: displayDescription,
  }
  const templateVariant =
    selectedPacket.template === 2 ||
    selectedPacket.template === 3 ||
    selectedPacket.template === 4 ||
    selectedPacket.template === 5 ||
    selectedPacket.template === 6
      ? selectedPacket.template
      : 1
  let popupLayout = {
    header: '',
    headerContent: '',
    closeButton: '',
    body: 'pt-7',
    stats: 'rounded-xl',
    button: 'rounded-xl',
  }
  if (selectedPacket.template === 2) {
    popupLayout = {
      header: 'text-center',
      headerContent: 'justify-center',
      closeButton: 'absolute right-5 top-4',
      body: 'pt-5',
      stats: 'rounded-xl',
      button: 'rounded-xl',
    }
  } else if (selectedPacket.template === 3) {
    popupLayout.closeButton = 'absolute right-5 top-4'
    popupLayout.body = 'pt-6'
    popupLayout.stats = 'rounded-lg'
    popupLayout.button = 'rounded-lg'
  }
  let stageStyle = 'border-[#f8d985]/45'
  if (templateVariant === 2) {
    stageStyle = 'border-dashed border-[#f8d985]/65'
  } else if (templateVariant === 3) {
    stageStyle = 'border-double border-[#f8d985]/55'
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className='w-[calc(100%-1.5rem)] max-w-md border-0 bg-transparent p-0 shadow-none ring-0'
      >
        <DialogTitle className='sr-only'>{displayTitle}</DialogTitle>
        <DialogDescription className='sr-only'>
          {displayDescription || t('Red Packets')}
        </DialogDescription>
        {selectedPacket.template === 4 && (
          <RedPacketTemplate4
            packet={displayPacket}
            senderId={selectedPacket.created_by}
            senderName={senderName}
            hasClaimed={hasClaimed}
            claimedAmount={claimedAmount}
            claimedAt={claimedAt}
            isClaiming={isClaiming}
            onClaim={handleClaim}
            onDismiss={dismiss}
          />
        )}
        {(selectedPacket.template === 5 || selectedPacket.template === 6) && (
          <RedPacketTemplate56
            variant={selectedPacket.template}
            packet={displayPacket}
            senderId={selectedPacket.created_by}
            senderName={senderName}
            hasClaimed={hasClaimed}
            claimedAmount={claimedAmount}
            claimedAt={claimedAt}
            isClaiming={isClaiming}
            onClaim={handleClaim}
            onDismiss={dismiss}
          />
        )}
        {selectedPacket.template !== 4 &&
          selectedPacket.template !== 5 &&
          selectedPacket.template !== 6 && (
            <div className='relative overflow-hidden rounded-[1.5rem] border border-[#f4c96b]/70 bg-[#a91224] text-white shadow-none'>
              <div className='pointer-events-none absolute inset-0 opacity-30'>
                <div className='absolute -top-20 -left-16 size-52 rounded-full border-[18px] border-[#f6d276]' />
                <div className='absolute -right-20 -bottom-24 size-64 rounded-full border-[22px] border-[#f6d276]' />
                <div className='absolute top-24 right-10 size-3 rounded-full bg-[#f6d276]' />
                <div className='absolute top-36 left-12 size-2 rounded-full bg-[#f6d276]' />
              </div>

              <div
                className={`relative border-b border-[#f6d276]/35 px-6 pt-5 pb-4 ${popupLayout.header}`}
              >
                <div
                  className={`flex items-center justify-between gap-3 text-[#ffe8a4] ${popupLayout.headerContent}`}
                >
                  <div className='flex items-center gap-2 text-xs font-semibold tracking-[0.22em] uppercase'>
                    <Gift className='size-4' aria-hidden='true' />
                    {t('Red Packets')}
                  </div>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-sm'
                    className={`text-white/75 hover:bg-white/10 hover:text-white ${popupLayout.closeButton}`}
                    aria-label={t('Close')}
                    onClick={dismiss}
                  >
                    <X className='size-4' aria-hidden='true' />
                  </Button>
                </div>
                <div className='mt-4 flex items-center gap-2 text-sm text-white/85'>
                  {senderAvatarUrl ? (
                    <img
                      alt=''
                      className='size-7 rounded-full border border-[#f8d985]/60'
                      src={senderAvatarUrl}
                    />
                  ) : (
                    <UserRound
                      className='size-4 text-[#ffe8a4]'
                      aria-hidden='true'
                    />
                  )}
                  <span>{senderName}</span>
                </div>
                <h2 className='mt-2 text-2xl leading-tight font-bold tracking-tight'>
                  {displayTitle}
                </h2>
                {displayDescription && (
                  <p className='mt-2 text-sm leading-6 text-white/75'>
                    {displayDescription}
                  </p>
                )}
              </div>

              <div
                className={`relative px-6 pb-6 text-center ${popupLayout.body}`}
              >
                <div className='relative mx-auto flex h-56 w-64 items-center justify-center'>
                  <div
                    className={`absolute size-52 rounded-full border ${stageStyle}`}
                  />
                  <div className='absolute size-40 rounded-full border border-[#f8d985]/20' />
                  <div className='absolute inset-x-12 top-8 h-px bg-[#f8d985]/65' />
                  <div className='absolute inset-x-16 bottom-8 h-px bg-[#f8d985]/45' />
                  <div className='absolute top-5 left-1/2 size-2 -translate-x-1/2 rotate-45 bg-[#f8d985]/80' />
                  <div className='absolute bottom-5 left-1/2 size-2 -translate-x-1/2 rotate-45 bg-[#f8d985]/80' />
                  <button
                    type='button'
                    aria-label={hasClaimed ? t('Received') : t('Claim')}
                    disabled={
                      hasClaimed || isClaiming || claimMutation.isPending
                    }
                    onClick={handleClaim}
                    className={`red-packet-circle absolute top-1/2 left-1/2 flex size-28 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-4 border-[#f8d985] bg-[#a91224] p-0 text-[#ffe8a4] shadow-[0_8px_18px_rgba(54,0,7,0.4)] transition-transform outline-none hover:scale-105 hover:bg-[#c51a2d] focus-visible:ring-2 focus-visible:ring-[#ffe8a4] disabled:cursor-default disabled:opacity-90 ${claimMotion}`}
                  >
                    <div className='absolute inset-1 rounded-full border border-[#f8d985]/55' />
                    {hasClaimed ? (
                      <Sparkles
                        className='relative size-10'
                        aria-hidden='true'
                      />
                    ) : (
                      <Gift className='relative size-10' aria-hidden='true' />
                    )}
                    <span className='absolute bottom-2 text-[0.58rem] font-semibold tracking-[0.12em] text-[#ffe8a4] uppercase'>
                      {hasClaimed ? t('Received') : t('Claim')}
                    </span>
                  </button>
                </div>

                {hasClaimed && (
                  <div className='mt-4'>
                    <p className='text-sm font-medium text-[#ffe8a4]'>
                      {t('Received')}
                    </p>
                    <p className='mt-1 text-5xl font-black tracking-tight text-[#ffe18d]'>
                      {formatRedPacketQuota(claimedAmount ?? 0)}
                    </p>
                    <p className='mt-2 text-sm text-white/75'>
                      {t('Claim succeeded')}
                    </p>
                  </div>
                )}

                <div
                  className={`mt-5 grid grid-cols-2 gap-2 border border-white/15 bg-black/10 p-3 text-left ${popupLayout.stats}`}
                >
                  <div className='flex items-center gap-2 text-xs text-white/75'>
                    <UsersRound
                      className='size-4 text-[#ffe8a4]'
                      aria-hidden='true'
                    />
                    <span>
                      {t('Remaining')} {selectedPacket.remaining_count}/
                      {selectedPacket.packet_count}
                    </span>
                  </div>
                  <div className='flex items-center justify-end gap-2 text-right text-xs text-white/75'>
                    <Clock3
                      className='size-4 text-[#ffe8a4]'
                      aria-hidden='true'
                    />
                    <span>{formatEndTime(selectedPacket.expire_at)}</span>
                  </div>
                </div>

                {hasClaimed && (
                  <Button
                    className={`mt-5 h-12 w-full border border-[#f8d985] bg-[#f8d985] text-base font-bold text-[#871322] hover:bg-[#ffe9a9] ${popupLayout.button}`}
                    onClick={dismiss}
                  >
                    {t('Close')}
                  </Button>
                )}
              </div>
            </div>
          )}
      </DialogContent>
    </Dialog>
  )
}
