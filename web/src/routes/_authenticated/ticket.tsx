/*
Copyright (C) 2023-2026 QuantumNous
*/
import { createFileRoute, Outlet } from '@tanstack/react-router'

import { ticketSearch } from '@/features/tickets/ticket'

function TicketLayout() {
  return <Outlet />
}

export const Route = createFileRoute('/_authenticated/ticket')({
  validateSearch: ticketSearch,
  component: TicketLayout,
})
