import { Gift, Radio, ShieldCheck, Trophy, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { getUserAvatarUrl } from '@/lib/avatar'
import { formatRedPacketQuota } from '@/lib/format'

import type { RedPacket } from './types'

interface RedPacketTemplate56Props {
  variant: 5 | 6
  packet: RedPacket
  senderId?: number
  senderName: string
  hasClaimed: boolean
  claimedAmount: number | null
  claimedAt: number | null
  isClaiming: boolean
  onClaim: () => void
  onDismiss: () => void
}

export function RedPacketTemplate56({
  variant,
  packet,
  senderId,
  senderName,
  hasClaimed,
  claimedAmount,
  claimedAt,
  isClaiming,
  onClaim,
  onDismiss,
}: RedPacketTemplate56Props) {
  const { t } = useTranslation()
  const isCyber = variant === 6
  const amount = claimedAmount ?? 0
  const rootClass = isCyber
    ? 'red-packet-template6-card'
    : 'red-packet-template5-card'
  const prefix = isCyber ? 'red-packet-template6' : 'red-packet-template5'
  const countLabel = `${packet.packet_count - packet.remaining_count}/${packet.packet_count}`
  const avatarUrl = getUserAvatarUrl(senderId)
  const avatarStyle = avatarUrl
    ? { backgroundImage: `url(${avatarUrl})` }
    : undefined

  return (
    <div className={rootClass}>
      <button
        type='button'
        className={`${prefix}-close`}
        aria-label={t('Close')}
        onClick={onDismiss}
      >
        <X className='size-4' aria-hidden='true' />
      </button>
      {!hasClaimed ? (
        <div className={`${prefix}-cover`}>
          {isCyber ? (
            <>
              <div className='red-packet-template6-alert-line' />
              <div className='red-packet-template6-system-text'>
                SYSTEM.NODE // ONLINE
              </div>
              <div className='red-packet-template6-badge'>QUANTUM ACCESS</div>
              <h2 className='red-packet-template6-header'>{packet.title}</h2>
              <p className='red-packet-template6-header-sub'>
                {t('Authorized node access')}
              </p>
              <div className='red-packet-template6-user-box'>
                <div
                  className='red-packet-template6-avatar'
                  style={avatarStyle}
                />
                <div className='min-w-0'>
                  <div className='red-packet-template6-name'>{senderName}</div>
                  <div className='red-packet-template6-blessing'>
                    {t('Congratulations')}
                  </div>
                </div>
              </div>
              <div className='red-packet-template6-desc'>
                <div className='red-packet-template6-desc-title'>
                  {t('Security distribution protocol')} //
                </div>
                <div className='red-packet-template6-desc-text'>
                  {packet.description || t('Red Packets')}
                </div>
              </div>
              <div className='red-packet-template6-btn-wrap'>
                <div className='red-packet-template6-radar' />
                <button
                  type='button'
                  className={`red-packet-template6-btn${isClaiming ? ' opening' : ''}`}
                  disabled={isClaiming}
                  aria-label={t('Open')}
                  onClick={onClaim}
                >
                  <span
                    className='red-packet-template6-scan-line-anim'
                    aria-hidden='true'
                  />
                  <Radio className='size-11' aria-hidden='true' />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className='red-packet-template5-envelope-flap' />
              <div className='red-packet-template5-content'>
                <div className='red-packet-template5-title'>{packet.title}</div>
                <div
                  className='red-packet-template5-avatar'
                  style={avatarStyle}
                />
                <div className='red-packet-template5-name'>{senderName}</div>
                <div className='red-packet-template5-blessing'>
                  {t('Congratulations')}
                </div>
                <div className='red-packet-template5-desc'>
                  <div className='red-packet-template5-desc-text'>
                    {packet.description || t('Red Packets')}
                  </div>
                </div>
              </div>
              <div className='red-packet-template5-btn-wrap'>
                <button
                  type='button'
                  className={`red-packet-template5-btn${isClaiming ? ' opening' : ''}`}
                  disabled={isClaiming}
                  aria-label={t('Open')}
                  onClick={onClaim}
                >
                  <span
                    className='red-packet-template5-btn-ring'
                    aria-hidden='true'
                  />
                  <Gift className='size-11' aria-hidden='true' />
                </button>
              </div>
              <div className='red-packet-template5-bottom'>
                {t('Red Packets')}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className={`${prefix}-result`}>
          <div className={`${prefix}-scroll-box`}>
            <div className={`${prefix}-res-top`}>
              <div className={`${prefix}-res-avatar`} style={avatarStyle} />
              <div className={`${prefix}-res-name`}>{senderName}</div>
              <div className={`${prefix}-res-amount`}>
                {formatRedPacketQuota(amount)}
              </div>
              <div className={`${prefix}-res-note`}>
                {isCyber ? (
                  <ShieldCheck className='size-4' aria-hidden='true' />
                ) : null}
                {packet.description || t('Claim succeeded')}
              </div>
            </div>
            <div className={`${prefix}-records`}>
              <div className={`${prefix}-rec-head`}>
                <span>{t('Claim records')}</span>
                <span>{countLabel}</span>
              </div>
              <div className={`${prefix}-item me`}>
                <div className={`${prefix}-item-avatar`} style={avatarStyle} />
                <div className={`${prefix}-item-info`}>
                  <div className={`${prefix}-item-name`}>{t('Received')}</div>
                  <div className={`${prefix}-item-time`}>
                    {new Date(
                      (claimedAt ?? Math.floor(Date.now() / 1000)) * 1000
                    ).toLocaleString()}
                  </div>
                </div>
                <div className={`${prefix}-item-right`}>
                  <div className={`${prefix}-item-val`}>
                    {formatRedPacketQuota(amount)}
                  </div>
                  <div className={`${prefix}-item-best`}>
                    <Trophy className='size-3' aria-hidden='true' />
                    {t('Received')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
