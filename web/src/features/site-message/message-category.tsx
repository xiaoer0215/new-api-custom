/*
Copyright (C) 2023-2026 QuantumNous
*/
import {
  Crown,
  Gift,
  Headset,
  Megaphone,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react'

import { cn } from '@/lib/utils'

import type { MessageCategory } from './message-content'

const categories = {
  feature: [Zap, 'text-primary'],
  announcement: [Megaphone, 'text-primary'],
  billing: [ReceiptText, 'text-success'],
  security: [ShieldCheck, 'text-warning'],
  service: [Headset, 'text-primary'],
} as const

const eventIcons: Partial<Record<string, LucideIcon>> = {
  'wallet.topup': Wallet,
  'wallet.refund': RotateCcw,
  'wallet.redeem': Gift,
  'subscription.purchase': Wallet,
  'membership.purchase': Crown,
}

export function MessageCategoryIcon({
  category,
  source,
  className,
}: {
  category: MessageCategory
  source?: string
  className?: string
}) {
  const [DefaultIcon, color] = categories[category]
  const Icon = eventIcons[source ?? ''] ?? DefaultIcon
  return (
    <Icon
      aria-hidden
      className={cn(
        'size-4 shrink-0',
        source === 'membership.purchase' ? 'text-primary' : color,
        className
      )}
    />
  )
}
