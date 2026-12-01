import { Trophy, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { getUserAvatarUrl } from '@/lib/avatar'
import { formatRedPacketQuota } from '@/lib/format'

import type { RedPacket } from './types'

interface RedPacketTemplate4Props {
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

export function RedPacketTemplate4({
  packet,
  senderId,
  senderName,
  hasClaimed,
  claimedAmount,
  claimedAt,
  isClaiming,
  onClaim,
  onDismiss,
}: RedPacketTemplate4Props) {
  const { t } = useTranslation()
  const amount = claimedAmount ?? 0
  const avatarUrl = getUserAvatarUrl(senderId)

  return (
    <div className='red-packet-template4-popup-card'>
      <div className='red-packet-template4-scan-line' />
      <div className='red-packet-template4-hud red-packet-template4-hud-tl'>
        SYS.SEC // 2026
      </div>
      <div className='red-packet-template4-hud red-packet-template4-hud-br'>
        HASH: 0x9F...3A
      </div>
      <button
        type='button'
        className='red-packet-template4-close'
        aria-label={t('Close')}
        onClick={onDismiss}
      >
        <X className='size-4' aria-hidden='true' />
      </button>

      {!hasClaimed ? (
        <div className='red-packet-template4-cover'>
          <div className='red-packet-template4-cover-glow' />
          <div className='red-packet-template4-cover-content'>
            <div className='red-packet-template4-title-box'>
              <div className='red-packet-template4-title'>{packet.title}</div>
              <div className='red-packet-template4-subtitle'>
                QUANTUM ASSET AIRDROP
              </div>
            </div>
            <div
              className='red-packet-template4-avatar'
              style={
                avatarUrl ? { backgroundImage: `url(${avatarUrl})` } : undefined
              }
              aria-hidden='true'
            />
            <div className='red-packet-template4-sender'>{senderName}</div>
            <div className='red-packet-template4-blessing'>
              {t('Congratulations')}
            </div>
            <div className='red-packet-template4-desc-box'>
              <div className='red-packet-template4-desc-label'>{t('Note')}</div>
              <div className='red-packet-template4-desc-text'>
                {packet.description || t('Red Packets')}
              </div>
            </div>
          </div>
          <div className='red-packet-template4-energy-core'>
            <svg
              className='red-packet-template4-core-ring'
              viewBox='0 0 120 120'
              aria-hidden='true'
            >
              <circle
                cx='60'
                cy='60'
                r='56'
                fill='none'
                stroke='rgba(251, 191, 36, 0.8)'
                strokeWidth='2'
                strokeDasharray='15 15'
              />
              <circle
                cx='60'
                cy='60'
                r='48'
                fill='none'
                stroke='rgba(251, 191, 36, 0.3)'
                strokeWidth='4'
                strokeDasharray='30 10'
              />
            </svg>
            <button
              type='button'
              className={`red-packet-template4-core-btn${isClaiming ? ' opening' : ''}`}
              aria-label={t('Open')}
              aria-busy={isClaiming}
              disabled={isClaiming}
              onClick={onClaim}
            >
              <span className='red-packet-template4-core-text'>
                {t('Open')}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div className='red-packet-template4-opened'>
          <div className='red-packet-template4-scrollbox'>
            <div className='red-packet-template4-result-top'>
              <div
                className='red-packet-template4-result-avatar'
                style={
                  avatarUrl
                    ? { backgroundImage: `url(${avatarUrl})` }
                    : undefined
                }
                aria-hidden='true'
              />
              <div className='red-packet-template4-result-sender'>
                {senderName}
              </div>
              <div className='red-packet-template4-amount'>
                <span className='red-packet-template4-amount-num'>
                  {formatRedPacketQuota(amount)}
                </span>
              </div>
            </div>
            <div className='red-packet-template4-records'>
              <div className='red-packet-template4-records-header'>
                <span>{t('Claim records')}</span>
                <span>
                  {packet.packet_count - packet.remaining_count}/
                  {packet.packet_count}
                </span>
              </div>
              <div className='red-packet-template4-record'>
                <div
                  className='red-packet-template4-record-avatar'
                  style={
                    avatarUrl
                      ? { backgroundImage: `url(${avatarUrl})` }
                      : undefined
                  }
                  aria-hidden='true'
                />
                <div className='red-packet-template4-record-info'>
                  <div className='red-packet-template4-record-name'>
                    {t('Received')}
                  </div>
                  <div className='red-packet-template4-record-time'>
                    {new Date(
                      (claimedAt ?? Math.floor(Date.now() / 1000)) * 1000
                    ).toLocaleString()}
                  </div>
                </div>
                <div className='red-packet-template4-record-amount'>
                  {formatRedPacketQuota(amount)}
                </div>
                <Trophy
                  className='red-packet-template4-trophy'
                  aria-hidden='true'
                />
              </div>
            </div>
          </div>
          <button
            type='button'
            className='red-packet-template4-result-close'
            onClick={onDismiss}
          >
            {t('Close')}
          </button>
        </div>
      )}
    </div>
  )
}
