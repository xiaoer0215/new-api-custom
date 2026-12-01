export type CookieChoice = 'necessary' | 'analytics'
export const COOKIE_CHOICE_KEY = 'site-cookie-choice-v1'
export const COOKIE_SETTINGS_EVENT = 'site-cookie-settings-open'
const CHOICE_MAX_AGE = 180 * 24 * 60 * 60 * 1000

export function readCookieChoice(): CookieChoice | null {
  try {
    const saved = JSON.parse(localStorage.getItem(COOKIE_CHOICE_KEY) ?? 'null')
    if (
      !saved ||
      !Number.isFinite(saved.savedAt) ||
      saved.savedAt > Date.now() ||
      Date.now() - saved.savedAt > CHOICE_MAX_AGE
    ) {
      return null
    }
    return saved.choice === 'necessary' || saved.choice === 'analytics'
      ? saved.choice
      : null
  } catch {
    return null
  }
}

export function saveCookieChoice(choice: CookieChoice): void {
  try {
    localStorage.setItem(
      COOKIE_CHOICE_KEY,
      JSON.stringify({ choice, savedAt: Date.now() })
    )
  } catch {
    // The current visit still honors the choice when persistent storage is blocked.
  }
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
