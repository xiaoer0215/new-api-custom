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
import assert from 'node:assert/strict'

import { Window } from 'happy-dom'
import { afterAll, afterEach, describe, test } from 'vitest'

const domWindow = new Window()
const domGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLButtonElement',
  'HTMLInputElement',
  'HTMLFormElement',
  'SVGElement',
  'Node',
  'Element',
  'Event',
  'KeyboardEvent',
  'PointerEvent',
  'MouseEvent',
  'FocusEvent',
  'CustomEvent',
  'MutationObserver',
  'ResizeObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
] as const

for (const key of domGlobals) {
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: domWindow[key],
  })
}

const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { createInstance } = await import('i18next')
const { I18nextProvider, initReactI18next } = await import('react-i18next')
const { QueryClient, QueryClientProvider } =
  await import('@tanstack/react-query')
const { api } = await import('@/lib/api')
const { ApiKeysProvider, useApiKeys } = await import('../api-keys-provider')
const { ApiKeysDialogs } = await import('../api-keys-dialogs')

const i18n = createInstance()
await i18n.use(initReactI18next).init({
  lng: 'en',
  resources: { en: { translation: {} } },
})

const reactTestGlobals = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean
}
reactTestGlobals.IS_REACT_ACT_ENVIRONMENT = true

type ApiMethod = (url: string, data?: unknown) => Promise<{ data: unknown }>
type MockableApi = {
  get: ApiMethod
  post: ApiMethod
  put: ApiMethod
}
type RenderedDrawer = {
  host: HTMLDivElement
  queryClient: InstanceType<typeof QueryClient>
  root: ReturnType<typeof createRoot>
}

const apiClient = api as unknown as MockableApi
const originalGet = apiClient.get
const originalPost = apiClient.post
const originalPut = apiClient.put
let renderedDrawer: RenderedDrawer | null = null

function installApiFixtures(
  createdPayloads: Array<Record<string, unknown>>,
  hasPassword = true
) {
  apiClient.get = async (url) => {
    switch (url) {
      case '/api/user/self':
        return { data: { success: true, data: { has_password: hasPassword } } }
      case '/api/status':
        return { data: { data: { default_use_auto_group: true } } }
      case '/api/user/models':
      case '/api/user/models?group=default':
        return { data: { success: true, data: [] } }
      case '/api/user/self/groups':
        return {
          data: {
            success: true,
            data: {
              auto: {
                desc: 'Automatic routing',
                display_name_localized: { en: 'Automatic routing' },
                ratio: 'auto',
              },
              default: {
                desc: 'Standard access',
                display_name_localized: { en: 'Standard access' },
                ratio: 1,
              },
              vip: {
                desc: 'Priority access',
                display_name_localized: { en: 'Priority access' },
                ratio: 2,
              },
            },
          },
        }
      case '/api/token/auto-groups':
        return {
          data: {
            success: true,
            data: { groups: ['vip', 'default'], max_count: 3 },
          },
        }
      case '/api/token/1':
        return {
          data: {
            success: true,
            data: {
              id: 1,
              name: 'new-key',
              key: 'sk-created-secret-for-test',
              status: 1,
              remain_quota: 0,
              used_quota: 0,
              unlimited_quota: true,
              expired_time: -1,
              created_time: 1,
              accessed_time: 1,
              group: 'default',
              auto_groups: [],
              cross_group_retry: true,
              model_limits_enabled: false,
              model_limits: '',
              allow_ips: '',
              allow_user_quota_query: true,
            },
          },
        }
      default:
        throw new Error(`Unexpected GET ${url}`)
    }
  }
  apiClient.post = async (url, data) => {
    assert.equal(url, '/api/token/')
    assert.ok(data && typeof data === 'object')
    createdPayloads.push(data as Record<string, unknown>)
    return {
      data: {
        success: true,
        data: {
          id: createdPayloads.length,
          key: 'created-secret-for-test',
          key_reveal_window_seconds: 600,
        },
      },
    }
  }
  apiClient.put = async () => ({ data: { success: true, data: {} } })
}

async function waitForCondition(
  condition: () => boolean,
  failureMessage: string
): Promise<void> {
  if (condition()) return

  await new Promise<void>((resolve, reject) => {
    const observer = new MutationObserver(() => {
      if (!condition()) return
      clearTimeout(timeoutId)
      observer.disconnect()
      resolve()
    })
    const timeoutId = setTimeout(() => {
      observer.disconnect()
      reject(new Error(`${failureMessage}: ${document.body.textContent}`))
    }, 1500)

    observer.observe(document, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    })
  })
}

async function renderCreateDrawer(
  visibility: {
    show_ai_helper_import?: boolean
    show_profile_password_setup?: boolean
  } = {}
): Promise<void> {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const freshAt = Date.now() + 60_000
  queryClient.setQueryData(
    ['status'],
    { default_use_auto_group: true, ...visibility },
    { updatedAt: freshAt }
  )
  queryClient.setQueryData(
    ['user-models'],
    { success: true, data: [] },
    { updatedAt: freshAt }
  )
  queryClient.setQueryData(
    ['user-groups'],
    {
      success: true,
      data: {
        auto: {
          desc: 'Automatic routing',
          display_name_localized: { en: 'Automatic routing' },
          ratio: 'auto',
        },
        default: {
          desc: 'Standard access',
          display_name_localized: { en: 'Standard access' },
          ratio: 1,
        },
        vip: {
          desc: 'Priority access',
          display_name_localized: { en: 'Priority access' },
          ratio: 2,
        },
      },
    },
    { updatedAt: freshAt }
  )
  queryClient.setQueryData(
    ['token-auto-groups'],
    {
      success: true,
      data: { groups: ['vip', 'default'], max_count: 3 },
    },
    { updatedAt: freshAt }
  )
  renderedDrawer = { host, queryClient, root }

  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <ApiKeysProvider>
            <OpenCreateDrawerButton />
            <ApiKeysDialogs />
          </ApiKeysProvider>
        </I18nextProvider>
      </QueryClientProvider>
    )
  )
  await act(async () => findButton('Open create drawer', true).click())
  await act(async () =>
    waitForCondition(() => {
      const saveButton = findButton('Create key', false)
      return saveButton !== null && !saveButton.disabled
    }, 'API key drawer did not finish initializing')
  )
}

function OpenCreateDrawerButton() {
  const { setOpen } = useApiKeys()
  return (
    <button type='button' onClick={() => setOpen('create')}>
      Open create drawer
    </button>
  )
}

function findButton(text: string, required: true): HTMLButtonElement
function findButton(text: string, required: false): HTMLButtonElement | null
function findButton(text: string, required = true): HTMLButtonElement | null {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>('button'),
  ].find((candidate) => candidate.textContent?.includes(text))
  if (required) assert.ok(button, `Expected button containing "${text}"`)
  return button ?? null
}

function getControlByLabel<T extends HTMLElement>(labelText: string): T {
  const label = [...document.querySelectorAll<HTMLLabelElement>('label')].find(
    (candidate) =>
      candidate.textContent?.replace(/\s*\*$/, '').trim() === labelText
  )
  assert.ok(label, `Expected label "${labelText}"`)
  const formItem = label.closest('[data-slot="form-item"]')
  assert.ok(label.htmlFor)
  const control =
    formItem?.querySelector<HTMLElement>(
      '[role="switch"], [role="combobox"]'
    ) ??
    label.control ??
    label
      .closest('[data-slot="form-item"]')
      ?.querySelector<HTMLElement>(
        '[data-slot="form-control"], input, textarea, button[role="combobox"], [role="group"]'
      )
  assert.ok(control)
  return control as T
}

async function changeInput(input: HTMLInputElement, value: string) {
  await act(async () => {
    const valueSetter = Object.getOwnPropertyDescriptor(
      domWindow.HTMLInputElement.prototype,
      'value'
    )?.set
    assert.ok(valueSetter)
    valueSetter.call(input, value)
    input.dispatchEvent(
      new domWindow.Event('input', { bubbles: true }) as unknown as Event
    )
  })
}

async function selectComboboxOption(
  trigger: HTMLButtonElement,
  optionDescription: string
) {
  await act(async () => trigger.click())
  const dialog = [
    ...document.querySelectorAll<HTMLElement>('[role="dialog"]'),
  ].find((candidate) => candidate.textContent?.includes('Select a group'))
  assert.ok(dialog)
  const option = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => candidate.textContent?.includes(optionDescription)
  )
  assert.ok(option, `Expected option containing "${optionDescription}"`)
  await act(async () => option.click())
  const confirm = [
    ...dialog.querySelectorAll<HTMLButtonElement>('button'),
  ].find((candidate) => candidate.textContent?.includes('Confirm'))
  assert.ok(confirm)
  await act(async () => confirm.click())
}

afterEach(async () => {
  apiClient.get = originalGet
  apiClient.post = originalPost
  apiClient.put = originalPut
  domWindow.localStorage.clear()
  if (renderedDrawer) {
    await act(async () => renderedDrawer?.root.unmount())
    renderedDrawer.queryClient.clear()
    renderedDrawer.host.remove()
    renderedDrawer = null
  }
  document.body.replaceChildren()
})

afterAll(() => {
  domWindow.close()
})

describe('API keys mutate drawer Auto group integration', () => {
  test('marks the required key group with the shared red required indicator', async () => {
    installApiFixtures([])
    await renderCreateDrawer()

    const groupLabel = [
      ...document.querySelectorAll<HTMLLabelElement>('label'),
    ].find(
      (candidate) =>
        candidate.textContent?.replace(/\s*\*$/, '').trim() === 'Group'
    )
    assert.ok(groupLabel)

    const requiredIndicator = groupLabel.querySelector(
      '[data-slot="required-indicator"]'
    )
    assert.ok(requiredIndicator)
    assert.equal(requiredIndicator.textContent, '*')
    assert.ok(requiredIndicator.classList.contains('text-destructive'))
    assert.ok(getControlByLabel<HTMLButtonElement>('Group'))
  })

  test('gives the key name a full row and lets the group ratio wrap', async () => {
    installApiFixtures([])
    await renderCreateDrawer()

    const fields = document.querySelector('[data-key-settings-fields]')
    assert.ok(fields)
    assert.ok(fields.classList.contains('grid-cols-1'))

    const keyName = getControlByLabel<HTMLInputElement>('Key name')
    const groupSelector = getControlByLabel<HTMLButtonElement>('Group')
    assert.equal(
      keyName.closest('[data-slot="form-item"]')?.parentElement,
      fields
    )
    assert.equal(
      groupSelector.closest('[data-slot="form-item"]')?.parentElement,
      fields
    )
    assert.ok(groupSelector.firstElementChild?.classList.contains('flex-wrap'))
  })

  test('hides disabled entries while keeping passwordless key copying available', async () => {
    installApiFixtures([], false)
    await renderCreateDrawer({
      show_ai_helper_import: false,
      show_profile_password_setup: false,
    })
    await changeInput(
      getControlByLabel<HTMLInputElement>('Key name'),
      'oauth-key'
    )
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () => document.body.textContent?.includes('Save your API key') === true,
        'missing created key'
      )
    )
    assert.ok(!document.body.textContent?.includes('Import to AI Helper'))
    assert.ok(!document.body.textContent?.includes('To retrieve future keys'))
    assert.equal(findButton('Copy', true).disabled, false)
  })

  test('lets an account without a password save a key during the reveal window', async () => {
    const createdPayloads: Array<Record<string, unknown>> = []
    installApiFixtures(createdPayloads, false)
    await renderCreateDrawer()
    await changeInput(
      getControlByLabel<HTMLInputElement>('Key name'),
      'oauth-key'
    )
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () =>
          document.body.textContent?.includes('To retrieve future keys') ===
          true,
        'missing passwordless account guidance'
      )
    )
    const toggle = document.querySelector(
      '[role="switch"][aria-label="Allow later key retrieval"]'
    )
    assert.ok(toggle)
    assert.equal(toggle.getAttribute('aria-checked'), 'false')
    assert.equal(document.querySelector('input[type="password"]'), null)
    assert.equal(createdPayloads[0].key_reveal_policy, 'once')
    assert.equal(findButton('I have saved it', true).disabled, false)
    await act(async () => findButton('I have saved it', true).click())
    assert.ok(document.body.textContent?.includes('New API key created'))
  })

  test('shows the save-key dialog with password-protected retrieval enabled by default', async () => {
    const createdPayloads: Array<Record<string, unknown>> = []
    installApiFixtures(createdPayloads)
    await renderCreateDrawer()

    await changeInput(
      getControlByLabel<HTMLInputElement>('Key name'),
      'new-key'
    )
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () => document.body.textContent?.includes('Save your API key') === true,
        'save-key dialog did not open'
      )
    )

    const retrievalSwitch = document.querySelector<HTMLButtonElement>(
      '[role="switch"][aria-label="Allow later key retrieval"]'
    )
    assert.ok(retrievalSwitch)
    assert.equal(retrievalSwitch.getAttribute('aria-checked'), 'true')
    assert.ok(
      document.querySelector<HTMLInputElement>(
        'input[type="password"][aria-label="Password"]'
      )
    )
    assert.ok(document.body.textContent?.includes('sk-created-secret-for-test'))
  })

  test('labels each saved key by name and gives copy and import matching button dimensions', async () => {
    const createdPayloads: Array<Record<string, unknown>> = []
    installApiFixtures(createdPayloads)
    await renderCreateDrawer()

    await changeInput(
      getControlByLabel<HTMLInputElement>('Key name'),
      'new-key'
    )
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () => document.body.textContent?.includes('Save your API key') === true,
        'save-key dialog did not open'
      )
    )

    const retrievalSwitch = document.querySelector<HTMLButtonElement>(
      '[role="switch"][aria-label="Allow later key retrieval"]'
    )
    assert.ok(retrievalSwitch)
    await act(async () => retrievalSwitch.click())

    const keyCard = document.querySelector<HTMLElement>(
      '[data-slot="created-api-key-card"]'
    )
    assert.ok(keyCard, 'created key card is missing')
    assert.ok(keyCard.textContent?.includes('Name'))
    assert.ok(keyCard.textContent?.includes('new-key'))
    assert.ok(keyCard.textContent?.includes('API Key'))
    assert.ok(keyCard.textContent?.includes('Protected'))
    assert.ok(keyCard.querySelector('svg.lucide-shield-check'))

    const actionButtons = [...keyCard.querySelectorAll('button')]
    assert.equal(actionButtons.length, 2)
    assert.equal(actionButtons[0].textContent?.trim(), 'Copy')
    assert.equal(actionButtons[1].textContent?.trim(), 'Import to CC Switch')
    assert.equal(actionButtons[0].className, actionButtons[1].className)
    assert.ok(actionButtons.every((button) => button.classList.contains('h-9')))

    const footerButtons = [
      findButton('Later', true),
      findButton('I have saved it', true),
    ]
    assert.ok(footerButtons.every((button) => button.classList.contains('h-8')))
    assert.ok(
      footerButtons.every((button) => button.classList.contains('min-w-24'))
    )
  })

  test('keeps the created-key notice visible after choosing Later until dismissed', async () => {
    const createdPayloads: Array<Record<string, unknown>> = []
    installApiFixtures(createdPayloads)
    await renderCreateDrawer()

    await changeInput(
      getControlByLabel<HTMLInputElement>('Key name'),
      'new-key'
    )
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () => document.body.textContent?.includes('Save your API key') === true,
        'save-key dialog did not open'
      )
    )
    await act(async () => findButton('Later', true).click())
    await act(async () =>
      waitForCondition(
        () =>
          document.body.textContent?.includes('New API key created') === true,
        'created-key notice did not remain visible'
      )
    )

    const notice = document.querySelector('aside')
    assert.ok(notice)
    assert.ok(
      notice.querySelector<HTMLButtonElement>('button[aria-label="Close"]')
    )
    assert.ok(notice.textContent?.includes('Re-copy available for'))
  })

  test('imports a newly created key through the existing CC Switch dialog', async () => {
    const createdPayloads: Array<Record<string, unknown>> = []
    installApiFixtures(createdPayloads)
    await renderCreateDrawer()

    await changeInput(
      getControlByLabel<HTMLInputElement>('Key name'),
      'new-key'
    )
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () => document.body.textContent?.includes('Save your API key') === true,
        'save-key dialog did not open'
      )
    )
    const loginPassword = document.querySelector<HTMLInputElement>(
      'input[type="password"][aria-label="Password"]'
    )
    assert.ok(loginPassword)
    await changeInput(loginPassword, 'account-password')
    await act(async () => findButton('Import to CC Switch', true).click())
    await act(async () =>
      waitForCondition(
        () => document.body.textContent?.includes('Application') === true,
        'CC Switch import dialog did not open'
      )
    )

    assert.equal(createdPayloads.length, 1)
    assert.ok(document.body.textContent?.includes('Open CC Switch'))
  })

  test('hides the model picker until the owner turns on model limits', async () => {
    installApiFixtures([])
    await renderCreateDrawer()
    const toggle = getControlByLabel<HTMLButtonElement>('Model Limits')
    assert.equal(toggle.getAttribute('aria-checked'), 'false')
    assert.ok(
      !document.querySelector('input[aria-label="Search and select models"]')
    )
    await act(async () => toggle.click())
    assert.equal(toggle.getAttribute('aria-checked'), 'true')
    assert.ok(
      document.querySelector('input[aria-label="Search and select models"]')
    )
  })

  test('lets the owner disable account quota queries before creating a key', async () => {
    const createdPayloads: Array<Record<string, unknown>> = []
    installApiFixtures(createdPayloads)
    await renderCreateDrawer()
    assert.ok(document.body.textContent?.includes('Access permissions'))
    const toggle = getControlByLabel<HTMLButtonElement>(
      'Allow querying user quota'
    )
    assert.equal(toggle.getAttribute('aria-checked'), 'true')
    await act(async () => toggle.click())
    assert.equal(toggle.getAttribute('aria-checked'), 'false')
    await changeInput(
      getControlByLabel<HTMLInputElement>('Key name'),
      'restricted'
    )
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () => createdPayloads.length === 1,
        'API key was not created'
      )
    )
    assert.equal(createdPayloads[0]?.allow_user_quota_query, false)
  })

  test('creates an inactive key with a one hour lifetime directly from the dialog', async () => {
    const createdPayloads: Array<Record<string, unknown>> = []
    installApiFixtures(createdPayloads)
    await renderCreateDrawer()
    await changeInput(getControlByLabel<HTMLInputElement>('Key name'), 'staged')
    const toggle = document.querySelector<HTMLButtonElement>(
      '[role="switch"][aria-label="Enable immediately after creation"]'
    )
    assert.ok(toggle)
    assert.equal(toggle.getAttribute('aria-checked'), 'true')
    await act(async () => toggle.click())
    const before = Math.floor(Date.now() / 1000)
    await act(async () => findButton('1 Hour', true).click())
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () => createdPayloads.length === 1,
        'API key was not created'
      )
    )
    assert.equal(createdPayloads[0]?.status, 2)
    const expiry = Number(createdPayloads[0]?.expired_time)
    assert.ok(
      expiry >= before + 3600 && expiry <= Math.floor(Date.now() / 1000) + 3600
    )
  })

  test('inherits the root Auto order and sends an empty override for every batch-created key', async () => {
    const createdPayloads: Array<Record<string, unknown>> = []
    installApiFixtures(createdPayloads)
    await renderCreateDrawer()

    const groupTrigger = getControlByLabel<HTMLButtonElement>('Group')
    assert.equal(groupTrigger.textContent?.includes('Automatic routing'), true)
    const order = document.querySelector('summary')
    assert.ok(order?.textContent?.includes('Auto group order'))
    assert.ok(findButton('Add Auto group', true))
    assert.equal(
      document.body.textContent?.includes('Cross-group retry'),
      false
    )

    await changeInput(getControlByLabel<HTMLInputElement>('Key name'), 'batch')
    await changeInput(getControlByLabel<HTMLInputElement>('Quantity'), '2')
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () => createdPayloads.length === 2,
        'batch API keys were not created'
      )
    )

    assert.equal(createdPayloads.length, 2)
    assert.equal(createdPayloads[0]?.name, 'batch')
    for (const payload of createdPayloads) {
      assert.equal(payload.group, 'auto')
      assert.deepEqual(payload.auto_groups, [])
      assert.equal(payload.cross_group_retry, true)
    }
  })

  test('inherits global Auto when switching back without a custom order', async () => {
    const createdPayloads: Array<Record<string, unknown>> = []
    installApiFixtures(createdPayloads)
    await renderCreateDrawer()

    const groupTrigger = getControlByLabel<HTMLButtonElement>('Group')
    await selectComboboxOption(groupTrigger, 'Standard access')
    await selectComboboxOption(groupTrigger, 'Automatic routing')

    await changeInput(getControlByLabel<HTMLInputElement>('Key name'), 'custom')
    await act(async () => findButton('Create key', true).click())
    await act(async () =>
      waitForCondition(
        () => createdPayloads.length === 1,
        'custom-order API key was not created'
      )
    )
    assert.deepEqual(createdPayloads[0]?.auto_groups, [])
    assert.equal(createdPayloads[0]?.cross_group_retry, true)
  })
})
