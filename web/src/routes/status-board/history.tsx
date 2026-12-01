import { createFileRoute } from '@tanstack/react-router'

import { StatusBoardPage } from '@/features/status-board'

export const Route = createFileRoute('/status-board/history')({
  component: StatusBoardPage,
})
