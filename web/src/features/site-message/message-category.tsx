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
  feature: [Zap, 'text-violet-600 dark:text-violet-300'],
  announcement: [Megaphone, 'text-info'],
  billing: [ReceiptText, 'text-success'],
  security: [ShieldCheck, 'text-warning'],
  service: [Headset, 'text-blue-600 dark:text-blue-300'],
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
  let tone: string = color
  if (source === 'membership.purchase') {
    tone = 'text-violet-600 dark:text-violet-300'
  }
  if (source === 'wallet.refund') tone = 'text-warning'
  return <Icon aria-hidden className={cn('size-4 shrink-0', tone, className)} />
}
