import { useQueryClient } from '@tanstack/react-query'
import { useEffect, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'

import { getApiKeys } from '@/features/keys/api'
import { ApiKeysDialogs } from '@/features/keys/components/api-keys-dialogs'
import {
  ApiKeysProvider,
  useApiKeys,
} from '@/features/keys/components/api-keys-provider'
import { apiKeyGroupOption } from '@/features/keys/lib/group-option'
import { keyProtection } from '@/features/keys/lib/key-protection'
import { getUserGroups } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

type Props = { frame: RefObject<HTMLIFrameElement | null> }
type TokenOption = {
  id: number
  name: string
  groupLabel: string
  policy?: string
  mask: string
  protection: ReturnType<typeof keyProtection>
  label: string
}

function TokenControls({ frame }: Props) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const { setOpen, resolveRealKey } = useApiKeys()
  useEffect(() => {
    const element = frame.current
    if (!element) return
    function create() {
      setOpen('create')
    }
    async function list(event: Event) {
      const { page, done } = (
        event as CustomEvent<{
          page: number
          done: (options: TokenOption[], total: number) => void
        }>
      ).detail
      try {
        const [res, groups] = await Promise.all([
          getApiKeys({ p: page, size: 50 }),
          queryClient
            .fetchQuery({
              queryKey: ['user-groups'],
              queryFn: async () => requireServerSuccess(await getUserGroups()),
              staleTime: 60_000,
            })
            .catch(() => undefined),
        ])
        if (!res.success || !res.data) throw res
        done(
          res.data.items.map((row) => {
            const protection = keyProtection(row)
            const group = row.group || ''
            const info = groups?.data?.[group]
            const groupLabel =
              group === 'auto'
                ? t('Auto')
                : info
                  ? apiKeyGroupOption(group, info, i18n.language).label
                  : group || t('Follow user group')
            return {
              id: row.id,
              name: row.name,
              groupLabel,
              policy: row.key_reveal_policy,
              mask: row.key?.includes('*') ? 'sk-' + row.key : '',
              protection,
              label:
                protection === 'red' ? t('Needs attention') : t('Protected'),
            }
          }),
          res.data.total
        )
      } catch (error) {
        handleServerError(error, t('Failed to load API keys'))
        done([], 0)
      }
    }
    async function reveal(event: Event) {
      const { option, done } = (
        event as CustomEvent<{
          option: TokenOption
          done: (key: string | null) => void
        }>
      ).detail
      done(await resolveRealKey(option.id, option.policy))
    }
    element.addEventListener('docs-create-token', create)
    element.addEventListener('docs-list-tokens', list)
    element.addEventListener('docs-reveal-token', reveal)
    return () => {
      element.removeEventListener('docs-create-token', create)
      element.removeEventListener('docs-list-tokens', list)
      element.removeEventListener('docs-reveal-token', reveal)
    }
  }, [frame, setOpen, resolveRealKey, t, queryClient, i18n.language])
  return (
    <ApiKeysDialogs
      onCreated={(key, importToCcs, { id, name }) =>
        frame.current?.dispatchEvent(
          new CustomEvent('docs-token-created', {
            detail: { key, importToCcs, id, name },
          })
        )
      }
    />
  )
}

export function DocsTokenControls(props: Props) {
  return (
    <ApiKeysProvider>
      <TokenControls {...props} />
    </ApiKeysProvider>
  )
}
