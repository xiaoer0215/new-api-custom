import { afterEach, expect, it, vi } from 'vitest'

import { loadWalletTailwind } from '../wallet-tailwind'

const source = 'https://cdn.tailwindcss.com/3.4.17'

afterEach(() => {
  document
    .querySelectorAll(`script[src="${source}"]`)
    .forEach((script) => script.remove())
  vi.unstubAllGlobals()
})

it('loads the requested CDN once across repeated wallet mounts', () => {
  loadWalletTailwind()
  loadWalletTailwind()
  const scripts = document.querySelectorAll<HTMLScriptElement>(
    `script[src="${source}"]`
  )
  expect(scripts).toHaveLength(1)
  expect(scripts[0].async).toBe(true)
})

it('scopes loaded utilities to the wallet without enabling global resets or transform defaults', () => {
  const runtime = { config: {} }
  vi.stubGlobal('tailwind', runtime)
  loadWalletTailwind()
  document
    .querySelector(`script[src="${source}"]`)
    ?.dispatchEvent(new Event('load'))
  expect(runtime.config).toMatchObject({
    prefix: 'wallet-tw-',
    important: '#wallet-cdn-scope',
    corePlugins: expect.not.arrayContaining(['preflight']),
  })
  expect(runtime.config).toMatchObject({
    corePlugins: expect.not.arrayContaining(['transform']),
  })
})

it('allows a later wallet visit to retry after a failed CDN request', () => {
  loadWalletTailwind()
  const failed = document.querySelector(`script[src="${source}"]`)
  failed?.dispatchEvent(new Event('error'))
  expect(failed?.isConnected).toBe(false)
  loadWalletTailwind()
  expect(document.querySelector(`script[src="${source}"]`)).not.toBe(failed)
  expect(document.querySelectorAll(`script[src="${source}"]`)).toHaveLength(1)
})
