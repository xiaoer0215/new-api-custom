import { useNavigate } from '@tanstack/react-router'
import { useCallback } from 'react'

import { LOG_TYPE_ENUM } from '@/features/usage-logs/constants'

/** Overview data uses Unix seconds, while the logs route accepts milliseconds. */
export function useOverviewLogLink() {
  const navigate = useNavigate()
  return useCallback(
    (start: number, end: number, model?: string) => {
      void navigate({
        to: '/usage-logs/$section',
        params: { section: 'common' },
        search: {
          scope: 'self',
          startTime: start * 1000,
          endTime: end * 1000,
          model,
          type: [String(LOG_TYPE_ENUM.CONSUME)],
          page: 1,
        },
      })
    },
    [navigate]
  )
}
