import { useSyncExternalStore } from 'react'

import { readCookieChoice, subscribeCookieChoice } from '@/lib/cookie-choice'

export {
  COOKIE_CHOICE_KEY,
  readCookieChoice,
  saveCookieChoice,
  type CookieChoice,
} from '@/lib/cookie-choice'

export function useCookieChoice() {
  return useSyncExternalStore(
    subscribeCookieChoice,
    readCookieChoice,
    () => null
  )
}

export function enableConsentedAnalytics(): void {
  document
    .querySelectorAll<HTMLScriptElement>(
      'script[type="text/plain"][data-cookie-consent="analytics"]'
    )
    .forEach((marker) => {
      if (marker.dataset.activated === 'true') return
      marker.dataset.activated = 'true'
      const script = document.createElement('script')
      for (const attribute of marker.attributes) {
        if (!['type', 'data-src', 'data-activated'].includes(attribute.name)) {
          script.setAttribute(attribute.name, attribute.value)
        }
      }
      if (marker.dataset.src) script.src = marker.dataset.src
      script.textContent = marker.textContent
      marker.after(script)
    })
}

export function clearAnalyticsCookies(): void {
  const hostname = window.location.hostname
  const parts = hostname.split('.')
  const domains = ['', ...parts.map((_, index) => parts.slice(index).join('.'))]
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.trim().split('=')[0]
    if (!/^(_ga(?:_|$)|_gid$|_gat(?:_|$)|umami)/.test(name)) continue
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; Path=/;${domain ? ` Domain=${domain};` : ''}`
    }
  }
}
