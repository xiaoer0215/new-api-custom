import type { ApiKey } from '../types'

export function keyProtection(
  key: Pick<ApiKey, 'key_reveal_policy' | 'allow_ips' | 'key_reveal_once'>
) {
  if (key.key_reveal_policy === 'password' || key.allow_ips?.trim())
    return 'green'
  if (key.key_reveal_policy === 'once' || key.key_reveal_once) return 'amber'
  return 'red'
}
