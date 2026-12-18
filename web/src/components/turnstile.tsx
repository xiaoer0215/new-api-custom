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
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription } from '@/components/ui/alert'

declare global {
  interface Window {
    turnstile?: {
      render: (
        element: HTMLElement,
        options: Record<string, unknown>
      ) => string | void
      remove?: (widgetId: string) => void
    }
  }
}

interface TurnstileProps {
  siteKey: string
  onVerify: (token: string) => void
  onExpire?: () => void
  className?: string
}

export function Turnstile(props: TurnstileProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement | null>(null)
  const callbacks = useRef(props)
  callbacks.current = props
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!props.siteKey) return
    const container = ref.current
    let disposed = false
    let rendered = false
    let widgetId: string | void
    const fail = () => {
      if (disposed) return
      callbacks.current.onVerify('')
      callbacks.current.onExpire?.()
      setFailed(true)
    }
    const render = () => {
      if (disposed || rendered || !container || !window.turnstile) return
      try {
        widgetId = window.turnstile.render(container, {
          sitekey: props.siteKey,
          callback: (token: string) => {
            if (disposed) return
            setFailed(false)
            callbacks.current.onVerify(token)
          },
          'error-callback': fail,
          'expired-callback': () => {
            if (disposed) return
            callbacks.current.onVerify('')
            callbacks.current.onExpire?.()
          },
        })
        rendered = true
      } catch {
        fail()
      }
    }
    let script = document.querySelector<HTMLScriptElement>('#cf-turnstile')
    const created = !script
    if (!script) {
      script = document.createElement('script')
      script.id = 'cf-turnstile'
      script.src =
        'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.defer = true
    }
    const scriptFailed = () => {
      script?.setAttribute('data-load-failed', 'true')
      fail()
    }
    script.addEventListener('load', render)
    script.addEventListener('error', scriptFailed)
    if (created) document.head.appendChild(script)
    if (window.turnstile) render()
    else if (script.getAttribute('data-load-failed') === 'true') fail()
    return () => {
      disposed = true
      script?.removeEventListener('load', render)
      script?.removeEventListener('error', scriptFailed)
      if (typeof widgetId === 'string') window.turnstile?.remove?.(widgetId)
      container?.replaceChildren()
    }
  }, [props.siteKey, attempt])

  if (!props.siteKey) {
    return (
      <Alert variant='destructive'>
        <AlertDescription>
          {t('Turnstile is enabled but site key is empty.')}
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <div className={props.className}>
      <div ref={ref} />
      {failed && (
        <div role='alert' className='text-destructive mt-2 text-xs'>
          <span>{t('Human verification failed to load. Please retry.')}</span>{' '}
          <button
            type='button'
            className='underline'
            onClick={() => {
              const script = document.querySelector('#cf-turnstile')
              if (!window.turnstile) script?.remove()
              setFailed(false)
              setAttempt((current) => current + 1)
            }}
          >
            {t('Retry')}
          </button>
        </div>
      )}
    </div>
  )
}
