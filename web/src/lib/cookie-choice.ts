export type CookieChoice = 'necessary' | 'analytics'
export const COOKIE_CHOICE_KEY = 'site-cookie-choice-v1'
const COOKIE_CHOICE_EVENT = 'site-cookie-choice-changed'
const CHOICE_MAX_AGE = 180 * 24 * 60 * 60 * 1000

let sessionChoice: CookieChoice | null = null

export function readCookieChoice(): CookieChoice | null {
  if (sessionChoice) return sessionChoice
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
    sessionChoice = null
  } catch {
    sessionChoice = choice
  }
  window.dispatchEvent(new Event(COOKIE_CHOICE_EVENT))
}

export function subscribeCookieChoice(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === COOKIE_CHOICE_KEY || event.key === null) {
      sessionChoice = null
      notify()
    }
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(COOKIE_CHOICE_EVENT, notify)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(COOKIE_CHOICE_EVENT, notify)
  }
}
