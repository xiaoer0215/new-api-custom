import { auth, settings, i18n, setLanguage, setDark } from './adapter.js'
import Docs from './DocsView-TiRYX_gR.js'
import { aM as createApp, aK as createRouter } from './vendor-vue-D_sMkKro.js'

const frame = window.frameElement
if (!frame) location.replace('/docs' + location.search + location.hash)
else await mount()

async function mount() {
  const destinations = {
    '/home': '/',
    '/login': '/sign-in',
    '/model-plaza': '/pricing',
    '/admin/dashboard': '/dashboard/overview',
    '/admin/usage': '/usage-logs/common',
    '/usage': '/usage-logs/common',
    '/monitor': '/status',
  }
  function hostUrl(path) {
    const url = new URL(path, location.origin)
    return (destinations[url.pathname] ?? url.pathname) + url.search + url.hash
  }
  function routeFromHost() {
    const url = new URL(frame.dataset.route, location.origin)
    return '/docs' + url.search + url.hash
  }
  function dispatch(path, replace) {
    frame.dispatchEvent(
      new CustomEvent('docs-navigate', {
        detail: { href: hostUrl(path), replace },
      })
    )
  }
  // The parent router owns browser history. The embedded router handles the
  // original document links without adding a second iframe history entry.
  const history = {
    base: '',
    location: routeFromHost(),
    state: {},
    createHref: (path) => (frame.dataset.prefix || '') + hostUrl(path),
    push(path) {
      this.location = path
      dispatch(path, false)
    },
    replace(path) {
      this.location = path
      if (path !== routeFromHost()) dispatch(path, true)
    },
    listen: () => () => {},
    destroy() {},
    go(delta) {
      parent.history.go(delta)
    },
  }
  const router = createRouter({
    history,
    routes: [
      { path: '/docs', component: Docs },
      { path: '/:rest(.*)', component: Docs },
    ],
    scrollBehavior(to, from) {
      if (to.hash)
        return {
          el: document.getElementById(to.hash.slice(1)) || document.body,
        }
      if (to.fullPath !== from.fullPath) return { top: 0 }
    },
  })
  router.beforeEach((to) => {
    if (to.path === '/docs') return true
    dispatch(to.fullPath, false)
    return false
  })
  function syncHost() {
    auth.isAuthenticated = frame.dataset.authenticated === 'true'
    auth.isAdmin = frame.dataset.admin === 'true'
    settings.apiBaseUrl = frame.dataset.apiBase
    settings.siteName = frame.dataset.siteName
    settings.siteLogo = frame.dataset.siteLogo
    setDark(frame.dataset.theme === 'dark')
    if (router.currentRoute.value.fullPath !== routeFromHost())
      void router.replace(routeFromHost())
    syncBrandLabel()
  }
  function syncBrandLabel() {
    const brand = document.querySelector('.docs-header > div:first-child > a')
    if (!brand) return
    let separator = brand.nextElementSibling
    let label = separator?.nextElementSibling
    if (!separator?.classList.contains('docs-brand-separator')) {
      separator = document.createElement('span')
      separator.className = 'docs-brand-separator'
      separator.setAttribute('aria-hidden', 'true')
      separator.textContent = '丨'
      label = document.createElement('span')
      label.className = 'docs-brand-docs'
      brand.after(separator, label)
    }
    const language = frame.dataset.language
    label.textContent =
      {
        zh: '文档',
        zhCN: '文档',
        zhTW: '文件',
        fr: 'Documentation',
        ja: 'ドキュメント',
        ru: 'Документация',
        vi: 'Tài liệu',
      }[language] || 'Docs'
    syncSidebarBrand(brand, label.textContent)
  }
  function syncSidebarBrand(brand, labelText) {
    const sidebar = document.querySelector('.docs-sidebar')
    if (!sidebar) return
    let row = sidebar.querySelector('.docs-sidebar-brand')
    if (!row) {
      row = document.createElement('div')
      row.className = 'docs-sidebar-brand'
      const link = brand.cloneNode(true)
      link.className = 'docs-sidebar-brand-link'
      row.append(link)
      const separator = document.createElement('span')
      separator.className = 'docs-brand-separator'
      separator.setAttribute('aria-hidden', 'true')
      separator.textContent = '丨'
      row.append(separator)
      const label = document.createElement('span')
      label.className = 'docs-brand-docs'
      row.append(label)
      sidebar.prepend(row)
    }
    row.querySelector('.docs-brand-docs').textContent = labelText
  }
  function syncAgentTitle() {
    const title = document.querySelector(
      '[data-testid="agent-detail-header"] h1'
    )
    const text = title?.textContent || ''
    const separator = text.lastIndexOf(' + ')
    if (separator > 0) title.textContent = text.slice(0, separator)
  }
  setDark(frame.dataset.theme === 'dark')
  await setLanguage(frame.dataset.language)
  const app = createApp(Docs)
  app.use(i18n)
  app.use(router)
  await router.isReady()
  syncHost()
  new MutationObserver((changes) => {
    syncHost()
    if (changes.some((change) => change.attributeName === 'data-language'))
      void setLanguage(frame.dataset.language)
  }).observe(frame, {
    attributes: true,
    attributeFilter: [
      'data-route',
      'data-authenticated',
      'data-admin',
      'data-api-base',
      'data-language',
      'data-site-name',
      'data-site-logo',
      'data-theme',
    ],
  })
  app.mount('#app')
  const docsRoot = document.querySelector('#app')
  if (docsRoot) {
    new MutationObserver(syncAgentTitle).observe(docsRoot, {
      childList: true,
      characterData: true,
      subtree: true,
    })
    requestAnimationFrame(syncAgentTitle)
  }
  const navigationToggle = document.querySelector(
    'button[aria-controls="docs-sidebar"]'
  )
  if (navigationToggle) {
    const notifySidebarState = () =>
      frame.dispatchEvent(
        new CustomEvent('docs-sidebar-toggle', {
          detail: {
            open: navigationToggle.getAttribute('aria-expanded') === 'true',
          },
        })
      )
    new MutationObserver(notifySidebarState).observe(navigationToggle, {
      attributes: true,
      attributeFilter: ['aria-expanded'],
    })
    requestAnimationFrame(notifySidebarState)
  }
  requestAnimationFrame(syncBrandLabel)
  window.focus()
}
