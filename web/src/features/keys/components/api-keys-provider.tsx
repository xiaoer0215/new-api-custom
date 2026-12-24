/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import React, { useState, useCallback, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { PasswordInput } from '@/components/password-input'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import useDialogState from '@/hooks/use-dialog'
import { useStatus } from '@/hooks/use-status'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'
import { getServerErrorSources } from '@/lib/server-error-message'

import { fetchTokenKey, fetchTokenKeysBatch } from '../api'
import { ERROR_MESSAGES } from '../constants'
import type { ApiKey, ApiKeysDialogType } from '../types'

type ApiKeysContextType = {
  showAIHelper: boolean
  showMagpie: boolean
  open: ApiKeysDialogType | null
  setOpen: (str: ApiKeysDialogType | null) => void
  currentRow: ApiKey | null
  setCurrentRow: React.Dispatch<React.SetStateAction<ApiKey | null>>
  refreshTrigger: number
  triggerRefresh: () => void
  resolvedKey: string
  setResolvedKey: React.Dispatch<React.SetStateAction<string>>
  resolveRealKey: (
    id: number,
    revealPolicy?: string,
    options?: { onPasswordVerified?: (key: string) => void }
  ) => Promise<string | null>
  revealKeyForCopy: (apiKey: ApiKey) => Promise<string | null>
  resolveRealKeysBatch: (ids: number[]) => Promise<Record<number, string>>
  resolvedKeys: Record<number, string>
  loadingKeys: Record<number, boolean>
  copiedKeyId: number | null
  markKeyCopied: (id: number) => void
  expiredRevealTokenId: number | null
  setExpiredRevealTokenId: React.Dispatch<React.SetStateAction<number | null>>
  rotatedSecret: string
  setRotatedSecret: React.Dispatch<React.SetStateAction<string>>
  revealedKey: { token: ApiKey; secret: string } | null
  setRevealedKey: React.Dispatch<
    React.SetStateAction<{ token: ApiKey; secret: string } | null>
  >
  passwordRevealDialogOpen: boolean
  submitPasswordReveal: (password: string) => void
  cancelPasswordReveal: () => void
}

const ApiKeysContext = React.createContext<ApiKeysContextType | null>(null)

export function ApiKeysProvider({ children }: { children: React.ReactNode }) {
  const { status } = useStatus()
  const { t } = useTranslation()
  const [open, setOpen] = useDialogState<ApiKeysDialogType>(null)
  const [currentRow, setCurrentRow] = useState<ApiKey | null>(null)
  const [refreshTrigger, setRefreshTrigger] = useState(0)
  const [resolvedKey, setResolvedKey] = useState('')

  const [resolvedKeys, setResolvedKeys] = useState<Record<number, string>>({})
  const [loadingKeys, setLoadingKeys] = useState<Record<number, boolean>>({})
  const pendingRequests = useRef<Record<number, Promise<string | null>>>({})

  const [copiedKeyId, setCopiedKeyId] = useState<number | null>(null)
  const [expiredRevealTokenId, setExpiredRevealTokenId] = useState<
    number | null
  >(null)
  const [rotatedSecret, setRotatedSecret] = useState('')
  const [revealedKey, setRevealedKey] = useState<{
    token: ApiKey
    secret: string
  } | null>(null)
  const [passwordRevealDialogOpen, setPasswordRevealDialogOpen] =
    useState(false)
  const [passwordRevealError, setPasswordRevealError] = useState('')
  const passwordRevealResolver = useRef<
    ((password: string | null) => void) | null
  >(null)
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    return () => clearTimeout(copiedTimerRef.current)
  }, [])

  const markKeyCopied = useCallback((id: number) => {
    setCopiedKeyId(id)
    clearTimeout(copiedTimerRef.current)
    copiedTimerRef.current = setTimeout(() => setCopiedKeyId(null), 2000)
  }, [])

  const triggerRefresh = useCallback(() => {
    setRefreshTrigger((prev) => prev + 1)
  }, [])

  const requestRevealPassword = useCallback((): Promise<string | null> => {
    setPasswordRevealDialogOpen(true)
    return new Promise((resolve) => {
      passwordRevealResolver.current = resolve
    })
  }, [])

  const submitPasswordReveal = useCallback((password: string) => {
    passwordRevealResolver.current?.(password)
    passwordRevealResolver.current = null
    setPasswordRevealDialogOpen(false)
  }, [])

  const cancelPasswordReveal = useCallback(() => {
    passwordRevealResolver.current?.(null)
    passwordRevealResolver.current = null
    setPasswordRevealDialogOpen(false)
  }, [])

  const resolveRealKey = useCallback(
    async (
      id: number,
      revealPolicy?: string,
      options?: { onPasswordVerified?: (key: string) => void }
    ): Promise<string | null> => {
      if (!revealPolicy && resolvedKeys[id]) {
        return resolvedKeys[id]
      }
      if (id in pendingRequests.current) return pendingRequests.current[id]

      const request = (async () => {
        setLoadingKeys((prev) => ({ ...prev, [id]: true }))
        try {
          let passwordVerified = false
          let res = await fetchTokenKey(id)
          if (
            revealPolicy === 'password' &&
            res.code === 'TOKEN_KEY_PASSWORD_REQUIRED'
          ) {
            setPasswordRevealError('')
            while (true) {
              const password = await requestRevealPassword()
              if (password === null) return null
              try {
                res = await fetchTokenKey(id, password)
                if (res.success) {
                  passwordVerified = true
                  break
                }
                setPasswordRevealError(
                  res.message_key
                    ? t(res.message_key)
                    : t('Invalid login password')
                )
              } catch (error) {
                const invalidPassword = getServerErrorSources(error).some(
                  (source) =>
                    source.message_key === 'Invalid login password' ||
                    source.code === 'INVALID_LOGIN_PASSWORD' ||
                    source.message === 'Invalid login password' ||
                    source.data === 'Invalid login password'
                )
                setPasswordRevealError(
                  invalidPassword
                    ? t('Invalid login password')
                    : t(ERROR_MESSAGES.UNEXPECTED)
                )
              }
            }
          }
          if (res.success && res.data?.key) {
            const fullKey = `sk-${res.data.key}`
            if (passwordVerified) {
              options?.onPasswordVerified?.(fullKey)
            }
            if (!revealPolicy) {
              setResolvedKeys((prev) => ({ ...prev, [id]: fullKey }))
            }
            return fullKey
          }
          if (
            res.code === 'TOKEN_KEY_REVEAL_EXPIRED' ||
            res.code === 'TOKEN_KEY_PASSWORD_NOT_SET'
          ) {
            setExpiredRevealTokenId(id)
            toast.error(t('Unable to retrieve this API key'))
            return null
          }
          handleServerError(res, t(ERROR_MESSAGES.UNEXPECTED))
          return null
        } catch (error) {
          handleServerError(error, t(ERROR_MESSAGES.UNEXPECTED))
          return null
        } finally {
          delete pendingRequests.current[id]
          setLoadingKeys((prev) => {
            const next = { ...prev }
            delete next[id]
            return next
          })
        }
      })()

      pendingRequests.current[id] = request
      return request
    },
    [resolvedKeys, requestRevealPassword, t]
  )

  const revealKeyForCopy = useCallback(
    async (apiKey: ApiKey): Promise<string | null> => {
      let passwordVerified = false
      const key = await resolveRealKey(
        apiKey.id,
        apiKey.key_reveal_policy,
        {
          onPasswordVerified: () => {
            passwordVerified = true
          },
        }
      )
      if (!key) return null
      if (passwordVerified) {
        setRevealedKey({ token: apiKey, secret: key })
        const copied = await copyToClipboard(key)
        if (copied) {
          markKeyCopied(apiKey.id)
          toast.success(t('Copied!'))
        } else {
          toast.error(t('Failed to copy API key'))
        }
        return null
      }
      return key
    },
    [markKeyCopied, resolveRealKey, t]
  )

  const resolveRealKeysBatch = useCallback(
    async (ids: number[]): Promise<Record<number, string>> => {
      const uncachedIds = ids.filter((id) => !resolvedKeys[id])
      if (uncachedIds.length === 0) {
        const result: Record<number, string> = {}
        for (const id of ids) result[id] = resolvedKeys[id]
        return result
      }

      for (const id of uncachedIds) {
        setLoadingKeys((prev) => ({ ...prev, [id]: true }))
      }

      try {
        const res = await fetchTokenKeysBatch(uncachedIds)
        if (res.success && res.data?.keys) {
          const newKeys: Record<number, string> = {}
          for (const [idStr, key] of Object.entries(res.data.keys)) {
            newKeys[Number(idStr)] = `sk-${key}`
          }
          setResolvedKeys((prev) => ({ ...prev, ...newKeys }))

          const result: Record<number, string> = { ...newKeys }
          for (const id of ids) {
            if (resolvedKeys[id]) result[id] = resolvedKeys[id]
          }
          return result
        }
        handleServerError(res, t(ERROR_MESSAGES.UNEXPECTED))
        return {}
      } catch (error) {
        handleServerError(error, t(ERROR_MESSAGES.UNEXPECTED))
        return {}
      } finally {
        for (const id of uncachedIds) {
          setLoadingKeys((prev) => {
            const next = { ...prev }
            delete next[id]
            return next
          })
        }
      }
    },
    [resolvedKeys, t]
  )

  return (
    <ApiKeysContext
      value={{
        showAIHelper: status?.show_ai_helper_import !== false,
        showMagpie: status?.show_magpie_import !== false,
        open,
        setOpen,
        currentRow,
        setCurrentRow,
        refreshTrigger,
        triggerRefresh,
        resolvedKey,
        setResolvedKey,
        resolveRealKey,
        revealKeyForCopy,
        resolveRealKeysBatch,
        resolvedKeys,
        loadingKeys,
        copiedKeyId,
        markKeyCopied,
        expiredRevealTokenId,
        setExpiredRevealTokenId,
        rotatedSecret,
        setRotatedSecret,
        revealedKey,
        setRevealedKey,
        passwordRevealDialogOpen,
        submitPasswordReveal,
        cancelPasswordReveal,
      }}
    >
      {children}
      <PasswordRevealDialog
        open={passwordRevealDialogOpen}
        error={passwordRevealError}
        onSubmit={submitPasswordReveal}
        onCancel={cancelPasswordReveal}
      />
    </ApiKeysContext>
  )
}

function PasswordRevealDialog(props: {
  open: boolean
  error: string
  onSubmit: (password: string) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) {
          setPassword('')
          props.onCancel()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Verify login password')}</DialogTitle>
          <DialogDescription>
            {t('Enter your account login password to reveal this key')}
          </DialogDescription>
        </DialogHeader>
        <PasswordInput
          aria-label={t('Password')}
          autoComplete='current-password'
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {props.error && (
          <p role='alert' className='text-destructive text-sm'>
            {props.error}
          </p>
        )}
        <DialogFooter>
          <Button type='button' variant='outline' onClick={props.onCancel}>
            {t('Cancel')}
          </Button>
          <Button
            type='button'
            disabled={!password.trim()}
            onClick={() => {
              props.onSubmit(password)
              setPassword('')
            }}
          >
            {t('Confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useApiKeys = () => {
  const apiKeysContext = React.useContext(ApiKeysContext)

  if (!apiKeysContext) {
    throw new Error('useApiKeys has to be used within <ApiKeysContext>')
  }

  return apiKeysContext
}
