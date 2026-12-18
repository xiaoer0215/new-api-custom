/*
Copyright (C) 2023-2026 QuantumNous
*/
import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_authenticated/group-monitor')({
  beforeLoad: () => {
    throw redirect({ to: '/status-board', replace: true })
  },
})
