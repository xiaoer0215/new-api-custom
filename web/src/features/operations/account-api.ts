import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export async function readAccountOps<T>(path: string): Promise<T> {
  const response = await api.get(`/api/channel/${path}`)
  return requireServerSuccess(response.data).data
}

export function useAccountMutation(key: string) {
  const client = useQueryClient()
  const { t } = useTranslation()
  return useMutation({
    mutationFn: async (request: {
      path: string
      body?: object
      method?: 'post' | 'put'
    }) => {
      const response = await api[request.method ?? 'put'](
        `/api/channel/${request.path}`,
        request.body
      )
      requireServerSuccess(response.data)
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [key] })
      toast.success(t('Saved'))
    },
    onError: (error) => toast.error(error.message || t('Operation failed')),
  })
}
