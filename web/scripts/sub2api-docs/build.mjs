import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
// Run with the upstream checkout and a separate directory containing the Vue build dependencies.
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const [checkout, tooling] = process.argv.slice(2)
if (!checkout || !tooling) {
  throw new Error(
    'Usage: node build.mjs SUB2API_CHECKOUT BUILD_DEPENDENCIES_DIR'
  )
}
const here = path.dirname(fileURLToPath(import.meta.url))
const downloads = JSON.parse(
  readFileSync(path.join(here, '../../src/lib/client-downloads.json'), 'utf8')
)
const src = path.resolve(checkout, 'frontend/src')
const require = createRequire(path.resolve(tooling, 'package.json'))
const { build } = await import(
  pathToFileURL(
    require
      .resolve('vite/package.json')
      .replace('package.json', 'dist/node/index.js')
  )
)
const vue = require('@vitejs/plugin-vue').default
const adapter = path.join(here, 'adapter.js')
const guideModules = ['apiDocs', 'agentSetupGuides']
const localizedExports = ['getApiDocs', 'getAgentSetupCatalog']
const { compile, optimize } = createRequire(import.meta.url)(
  '@tailwindcss/node'
)
const { Scanner } = createRequire(import.meta.url)('@tailwindcss/oxide')
const compiler = await compile(
  `@import "tailwindcss/theme" layer(theme);
  @custom-variant dark (&:is(.dark *));
  @layer utilities { @tailwind utilities; }`,
  { base: here, onDependency() {} }
)
const candidates = new Scanner({
  sources: [
    { base: src, pattern: 'components/docs/**/*.{vue,ts}', negated: false },
    { base: src, pattern: 'views/public/DocsView.vue', negated: false },
    { base: here, pattern: 'KeyBar.vue', negated: false },
    { base: here, pattern: 'ConnectHub.vue', negated: false },
    { base: src, pattern: 'components/connect/*.vue', negated: false },
  ],
}).scan()
const utilities = optimize(compiler.build(candidates), { minify: true }).code
await build({
  root: path.resolve(tooling),
  publicDir: false,
  configFile: false,
  base: './',
  plugins: [
    vue(),
    {
      name: 'localized-docs-data',
      enforce: 'pre',
      transform(code, id) {
        const file = id.replaceAll('\\', '/')
        if (file.endsWith('/utils/magpieImport.ts')) {
          return code.replace(
            "'https://usemagpie.ai/#get'",
            JSON.stringify(downloads.magpie)
          )
        }
        if (file.endsWith('/components/docs/AgentBrandIcon.vue')) {
          const mobileIcons =
            /<!-- Chatbox mark -->[\s\S]*?(?=<!-- Fallback terminal mark -->)/
          if (!mobileIcons.test(code))
            throw new Error('Mobile app icon template changed')
          return code.replace(
            mobileIcons,
            `<img
            v-else-if="['chatbox', 'kelivo', 'rikkahub', 'cherry-studio'].includes(iconKey)"
            :src="'./agent-icons/' + iconKey + '.png'" :data-icon-size="size"
            class="docs-mobile-app-icon" alt="" />\n  `
          )
        }
        if (file.endsWith('/components/connect/ConnectAgentGrid.vue')) {
          return code
            .replace('<UIcon', '<Icon')
            .replace('name="i-lucide-arrow-right"', 'name="arrowRight"')
            .replace(
              "import AgentBrandIcon from '@/components/docs/AgentBrandIcon.vue'",
              "import Icon from '@/components/icons/Icon.vue'"
            )
            .replace(
              '<AgentBrandIcon :icon-key="item.iconKey" :platform="item.platform" size="md" />',
              '<img class="docs-agent-mark" :src="\'./agent-icons/\' + item.id + \'.svg\'" alt="" />'
            )
        }
        if (file.endsWith('/components/docs/AgentSetupGuide.vue')) {
          const cardIcon =
            '<AgentBrandIcon :icon-key="agent.iconKey" :platform="agent.platform" size="md" />'
          if (!code.includes(cardIcon))
            throw new Error('Agent card template changed')
          const importHeading =
            /({{ t\('docs\.agentSetup\.(?:magpieDetailTitle|ccsCompactTitle)', \{ agent: activeAgent\.name \}\) }})/g
          return code
            .replace(
              /:href="(catalog\.ccSwitchUrl|MAGPIE_DOWNLOAD_URL)"/g,
              'v-show="appStore?.showClientDownloads" :href="$1"'
            )
            .replace(
              importHeading,
              `$1 <span v-if="hasLiveKey" class="guide-status">{{ t('docs.agentSetup.paramKeyAutoFilled') }}</span>`
            )
            .replace(
              cardIcon,
              '<img class="docs-agent-mark" :src="agent.id === \'ccswitch-ecosystem\' ? ccSwitchCardLogo : \'./agent-icons/\' + agent.id + \'.svg\'" alt="" />'
            )
            .replace(
              'import AgentBrandIcon from',
              "import ccSwitchCardLogo from '@/assets/docs/ccswitch/cc-switch-logo.png'\nimport AgentBrandIcon from"
            )
            .replaceAll(
              /<AgentBrandIcon icon-key="(ccswitch|magpie)" size="sm"(?: inherit-color)? \/>/g,
              (_, brand) =>
                brand === 'ccswitch'
                  ? '<img class="connect-inline-mark" :src="ccSwitchCardLogo" alt="" />'
                  : '<span class="connect-inline-mark docs-magpie-mark" aria-hidden="true"></span>'
            )
        }
        if (file.endsWith('/views/public/DocsView.vue')) {
          const button = /<UButton\s+v-if="showBackToTop"[\s\S]*?<\/UButton>/
          const brand =
            /<router-link to="\/home"[^>]*>\s*<img :src="siteLogo[^>]*\/>\s*<span class="truncate">{{ siteName }}<\/span>\s*<\/router-link>/
          if (!button.test(code))
            throw new Error('Back-to-top template changed')
          if (!brand.test(code)) throw new Error('Docs brand template changed')
          return code
            .replace(
              button,
              `<Teleport to="body">
            <button v-if="showBackToTop" type="button" class="docs-back-to-top"
              data-testid="docs-back-to-top" :aria-label="t('docs.backToTop')" :title="t('docs.backToTop')" @click="scrollToTop">
              <Icon name="arrowUp" size="md" aria-hidden="true" />
              <span>{{ t('docs.backToTop') }}</span>
            </button>
          </Teleport>`
            )
            .replace(
              brand,
              `<router-link to="/home" class="docs-site-brand flex min-w-0 items-center gap-2 font-semibold tracking-tight text-highlighted" :aria-label="siteName">
              <img :src="displayedSiteLogo" alt="" class="docs-site-logo" :class="{ 'docs-site-logo-custom': appStore.hasCustomLogo }" @load="fitSiteLogo" />
              <span v-if="!appStore.hasCustomLogo" class="truncate">{{ siteName }}</span>
            </router-link>`
            )
            .replace(
              '<script setup lang="ts">',
              `<script setup lang="ts">
import { cropSiteLogo } from 'docs-site-logo'`
            )
            .replace(
              /const siteLogo = computed\([^\n]+\)/,
              `$&
const croppedSiteLogo = ref<{ source: string; url: string }>()
const displayedSiteLogo = computed(() => {
  const cropped = croppedSiteLogo.value
  if (appStore.hasCustomLogo && cropped?.source === siteLogo.value) return cropped.url
  return siteLogo.value || '/logo.png'
})
function fitSiteLogo(event: Event) {
  const image = event.currentTarget as HTMLImageElement
  if (!appStore.hasCustomLogo || image.getAttribute('src') !== siteLogo.value) return
  const url = cropSiteLogo(image)
  if (url) croppedSiteLogo.value = { source: siteLogo.value, url }
}`
            )
            .replace(
              /<button\s+type="button"\s+data-testid="docs-search-trigger"[\s\S]*?<\/button>/,
              ''
            )
            .replace(
              /<nav\b[^>]*:aria-label="t\('docs.title'\)"[\s\S]*?<\/nav>/,
              ''
            )
            .replace(
              "'integrations', 'account', 'reference'",
              "'integrations', 'reference'"
            )
            .replace(
              /(<router-link v-for="category in categories"[\s\S]*?<\/router-link>)/,
              '<nav class="docs-category-list" :aria-label="t(\'docs.navigation\')">$1</nav>'
            )
            .replace(
              '@click="openCategoryForTab(category)"',
              '@click="openCategoryForTab(category); mobileOpen = false"'
            )
            .replace(
              '</header>',
              `<router-link to="/dashboard" class="docs-console-link">{{ t('docs.api') }}</router-link>
            </header>`
            )
        }
        if (!id.replaceAll('\\', '/').endsWith('/data/agentSetupGuides.ts')) {
          return
        }
        // The Claude Desktop verification example uses x-api-key, which /v1/models accepts.
        return code
          .replace(
            '    ccSwitchUrl,',
            `    ccSwitchUrl: ${JSON.stringify(downloads.ccSwitch)},`
          )
          .replaceAll(/'\/v1\/(?:account\/key|sub2api\/key)'/g, "'/v1/models'")
          .replaceAll(
            /'\/v1\/(?:account\/summary|sub2api\/account)'/g,
            "'/api/usage/token/'"
          )
      },
      load(id) {
        if (!id.startsWith('\0docs:')) return
        const name = id.slice(6)
        const fn = localizedExports[guideModules.indexOf(name)]
        const source = JSON.stringify(
          path.join(src, 'data', `${name}.ts`).replaceAll('\\', '/')
        )
        const result =
          name === 'apiDocs'
            ? 'siteApiPages(original(locale, ...args), locale, args[0])'
            : 'original(locale, ...args)'
        return `export * from ${source}; import { ${fn} as original } from ${source};
        import { siteApiPages } from ${JSON.stringify(path.join(here, 'site-api.js').replaceAll('\\', '/'))};
        import { localize } from ${JSON.stringify(adapter.replaceAll('\\', '/'))};
        export function ${fn}(locale, ...args) { return localize(${result}, locale) }`
      },
      generateBundle(_options, bundle) {
        this.emitFile({
          type: 'asset',
          fileName: 'agent-icons/cc-switch.png',
          source: readFileSync(
            path.join(src, 'assets/docs/ccswitch/cc-switch-logo.png')
          ),
        })
        const files = Object.values(bundle)
        const entry = files.find(
          (item) => item.type === 'chunk' && item.isEntry
        )
        const css = files.find((item) => item.fileName.endsWith('.css'))
        this.emitFile({
          type: 'asset',
          fileName: 'guide-utilities.css',
          source: utilities,
        })
        const html = readFileSync(path.join(here, 'document.html'), 'utf8')
          .replace('DOCS_ENTRY', entry.fileName)
          .replace('DOCS_STYLE', css.fileName)
        this.emitFile({ type: 'asset', fileName: 'guide.html', source: html })
      },
    },
  ],
  resolve: {
    dedupe: ['vue', 'vue-i18n', 'vue-router'],
    alias: [
      ...guideModules.map((name) => ({
        find: `@/data/${name}`,
        replacement: `\0docs:${name}`,
        customResolver: (id) => id,
      })),
      ...[
        '@/stores/app',
        '@/stores/auth',
        '@/composables/useClipboard',
        '@/composables/useSiteTheme',
      ].map((find) => ({ find, replacement: adapter })),
      { find: '@/api/modelPlaza', replacement: path.join(here, 'plaza.js') },
      {
        find: 'docs-site-logo',
        replacement: path.resolve(here, '../../src/lib/crop-site-logo.ts'),
      },
      {
        find: '@/components/common/LocaleSwitcher.vue',
        replacement: path.join(here, 'locale-switcher.js'),
      },
      {
        find: '@/components/docs/DocsApiKeyBar.vue',
        replacement: path.join(here, 'KeyBar.vue'),
      },
      { find: '@', replacement: src },
    ],
  },
  build: {
    target: 'esnext',
    emptyOutDir: false,
    outDir: path.resolve(here, '../../public/sub2api-docs'),
    rollupOptions: {
      input: path.join(here, 'document.js'),
      output: {
        entryFileNames: 'docs-app-[hash].js',
        assetFileNames: 'docs-[name]-[hash][extname]',
      },
    },
  },
})
