/*
Copyright (C) 2023-2026 QuantumNous
*/
import { createFileRoute } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

const TicketPage = lazyFeatureComponent(
  () => import('@/features/tickets/ticket-page'),
  'TicketPage'
)

export const Route = createFileRoute('/_authenticated/ticket/')({
  component: () => <TicketPage />,
})
