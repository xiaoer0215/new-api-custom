/*
Copyright (C) 2023-2026 QuantumNous
*/
import { createFileRoute, Outlet } from '@tanstack/react-router'

function GroupMonitorLayout() {
  return <Outlet />
}

export const Route = createFileRoute('/_authenticated/group-monitor')({
  component: GroupMonitorLayout,
})
