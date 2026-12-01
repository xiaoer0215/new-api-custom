import { localize } from './adapter.js'
import { e as pages, b as agents } from './agentSetupGuides-DSdXRL6A.js'
import { integrationPages } from './tool-integrations.js'
export { _, r, c, d, f } from './agentSetupGuides-DSdXRL6A.js'
export const e = (locale, origin) => [
  ...localize(pages(locale, origin), locale),
  ...integrationPages(locale, origin),
]
export const b = (locale, ...options) =>
  localize(agents(locale, ...options), locale)
