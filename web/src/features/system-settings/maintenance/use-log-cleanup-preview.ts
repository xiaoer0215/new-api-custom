import { useQuery } from '@tanstack/react-query'

import { previewLogCleanup } from '../api'

export function useLogCleanupPreview(open: boolean, cutoff: number | null) {
  return useQuery({
    queryKey: ['log-cleanup-preview', cutoff, open],
    queryFn: () => previewLogCleanup(cutoff ?? 0),
    enabled: open && !!cutoff,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: 'always',
  })
}
