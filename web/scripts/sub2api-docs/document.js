import { createApp } from 'vue'
import { createRouter } from 'vue-router'

import Docs from '@/views/public/DocsView.vue'

import { auth, settings, i18n, setLanguage, setDark } from './adapter.js'
import ConnectHub from './ConnectHub.vue'

const frame = window.frameElement
if (!frame) location.replace('/docs' + location.search + location.hash)
else await mount()

async function mount() {
  const destinations = {
    '/home': '/',
    '/login': '/sign-in',
    '/model-plaza': '/pricing',
    '/admin/dashboard': '/dashboard/overview',
    '/dashboard': '/dashboard/overview',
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
    const path = frame.dataset.connect
      ? url.pathname.match(/\/connect\/[^/]+\/?$/)?.[0]
      : url.pathname.match(/\/docs\/?$/)?.[0]
    return path ? path + url.search + url.hash : null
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
      { path: '/connect/:agent', component: ConnectHub },
      { path: '/:rest(.*)', component: Docs },
    ],
    scrollBehavior(to, from) {
      if (to.hash) {
        return {
          el: document.getElementById(to.hash.slice(1)) || document.body,
        }
      }
      if (to.fullPath !== from.fullPath) return { top: 0 }
    },
  })
  router.beforeEach((to) => {
    if (
      frame.dataset.connect
        ? to.path.startsWith('/connect/')
        : to.path === '/docs'
    )
      return true
    if (
      to.path === '/keys' &&
      to.query.action === 'create' &&
      auth.isAuthenticated
    ) {
      frame.dispatchEvent(new CustomEvent('docs-create-token'))
      return false
    }
    dispatch(to.fullPath, false)
    return false
  })
  function syncHost() {
    auth.isAuthenticated = frame.dataset.authenticated === 'true'
    settings.showClientDownloads = frame.dataset.showClientDownloads === 'true'
    auth.isAdmin = frame.dataset.admin === 'true'
    settings.apiBaseUrl = frame.dataset.apiBase
    settings.siteName = frame.dataset.siteName
    settings.balanceEmpty = frame.dataset.balanceEmpty === 'true'
    settings.siteLogo = frame.dataset.siteLogo
    settings.hasCustomLogo = frame.dataset.siteCustomLogo === 'true'
    setDark(frame.dataset.theme === 'dark')
    const route = routeFromHost()
    if (route && router.currentRoute.value.fullPath !== route) {
      void router.replace(route)
    }
    syncBrandLabel()
  }
  function syncBrandLabel() {
    const brand = document.querySelector('.docs-header a')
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
  }
  setDark(frame.dataset.theme === 'dark')
  await setLanguage(frame.dataset.language)
  const app = createApp(frame.dataset.connect ? ConnectHub : Docs)
  app.use(i18n)
  app.use(router)
  await router.isReady()
  syncHost()
  new MutationObserver((changes) => {
    syncHost()
    if (changes.some((change) => change.attributeName === 'data-language')) {
      void setLanguage(frame.dataset.language)
    }
  }).observe(frame, {
    attributes: true,
    attributeFilter: [
      'data-route',
      'data-authenticated',
      'data-admin',
      'data-show-client-downloads',
      'data-balance-empty',
      'data-api-base',
      'data-language',
      'data-site-name',
      'data-site-logo',
      'data-site-custom-logo',
      'data-theme',
    ],
  })
  app.mount('#app')
  requestAnimationFrame(syncBrandLabel)
  window.focus()
}
