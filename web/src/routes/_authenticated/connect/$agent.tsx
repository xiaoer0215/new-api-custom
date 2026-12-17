import { createFileRoute } from '@tanstack/react-router'

import { Documentation } from '@/features/docs/documentation'

export const Route = createFileRoute('/_authenticated/connect/$agent')({
  validateSearch: (search): { tool?: string; variant?: string } => ({
    tool: typeof search.tool === 'string' ? search.tool : undefined,
    variant: typeof search.variant === 'string' ? search.variant : undefined,
  }),
  component: () => <Documentation connect />,
})
