<script setup>
import { computed, onMounted, onUnmounted, ref, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import Icon from '@/components/icons/Icon.vue'
import { fetchCcSwitchModels, defaultCcSwitchApp } from '@/utils/ccswitchImport'

import { useClipboard } from './adapter.js'
import CcsImport from './CcsImport.vue'
import TokenPicker from './TokenPicker.vue'

const props = defineProps({
  origin: String,
  siteName: String,
  isAuthenticated: Boolean,
  allowedCcsApps: Array,
  defaultCcsApp: String,
  preferredPlatform: String,
  showCcsImport: { type: Boolean, default: true },
})
const key = defineModel({ type: String })
const masked = defineModel('masked', { type: Boolean, default: true })
const emit = defineEmits([
  'models-loaded',
  'ccs-imported',
  'ccs-import-cancelled',
  'ccs-import-opened',
  'key-flow-settled',
])
const { t } = useI18n()
const router = useRouter()
const input = ref(null)
const draft = ref('')
const pending = ref(null)
const frame = window.frameElement
const options = ref([])
const selected = ref(null)
const page = ref(1)
const total = ref(0)
const loading = ref(false)
const activeKeyName = ref('')
const copiedKey = ref(false)
const models = ref([])
const modelsLoading = ref(false)
const modelsFailed = ref(false)
const reload = ref(0)
const maskedKeyText = computed(() =>
  key.value.length > 12
    ? key.value.slice(0, 7) + '••••••••' + key.value.slice(-4)
    : '••••••••'
)
const { copyToClipboard } = useClipboard()
let copiedTimer
async function copyActiveKey() {
  copiedKey.value = await copyToClipboard(key.value)
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copiedKey.value = false
  }, 2000)
}
function clearKey() {
  key.value = ''
  pending.value = null
  activeKeyName.value = ''
  copiedKey.value = false
  emit('ccs-import-cancelled')
}
watch(
  [key, reload],
  async ([secret], _, cleanup) => {
    const abort = new AbortController()
    cleanup(() => abort.abort())
    models.value = []
    modelsFailed.value = false
    modelsLoading.value = Boolean(secret)
    if (secret) {
      try {
        const list = await fetchCcSwitchModels(
          location.origin,
          secret,
          abort.signal
        )
        if (abort.signal.aborted) return
        models.value = list
      } catch {
        if (abort.signal.aborted) return
        modelsFailed.value = true
      }
    }
    modelsLoading.value = false
    emit('models-loaded', models.value)
  },
  { immediate: true }
)
const selectedToken = computed(() =>
  options.value.find((item) => item.id === selected.value)
)
function loadPage(nextPage) {
  if (!props.isAuthenticated || loading.value) return
  loading.value = true
  frame.dispatchEvent(
    new CustomEvent('docs-list-tokens', {
      detail: {
        page: nextPage,
        done(items, count) {
          options.value = items
          page.value = nextPage
          total.value = count
          selected.value = items[0]?.id ?? null
          loading.value = false
        },
      },
    })
  )
}
function unlock(importOptions) {
  if (!selectedToken.value || loading.value) return
  loading.value = true
  frame.dispatchEvent(
    new CustomEvent('docs-reveal-token', {
      detail: {
        option: selectedToken.value,
        done(secret) {
          loading.value = false
          if (!secret) return
          activeKeyName.value = selectedToken.value?.name
          key.value = secret
          nextTick(() =>
            importOptions
              ? openImportCcsModal(importOptions)
              : emit('key-flow-settled')
          )
        },
      },
    })
  )
}
function created(event) {
  key.value = event.detail.key ?? event.detail
  activeKeyName.value = event.detail.name || ''
  loadPage(1)
  nextTick(() =>
    event.detail.importToCcs ? openImportCcsModal() : emit('key-flow-settled')
  )
}
onMounted(() => {
  frame.addEventListener('docs-token-created', created)
  loadPage(1)
})
onUnmounted(() => {
  frame.removeEventListener('docs-token-created', created)
  clearTimeout(copiedTimer)
})
function apply() {
  if (!draft.value.trim()) return
  activeKeyName.value = ''
  key.value = draft.value.trim()
  draft.value = ''
  nextTick(() => emit('key-flow-settled'))
}
function requestFill() {
  input.value?.focus()
}
function openCreateModal() {
  if (props.isAuthenticated)
    frame.dispatchEvent(new CustomEvent('docs-create-token'))
  else router.push({ path: '/login', query: { redirect: frame.dataset.route } })
}
function openImportCcsModal(options = {}) {
  if (!props.showCcsImport) return
  if (!key.value) {
    if (selectedToken.value) unlock(options)
    else requestFill()
    return
  }
  const platform = options.platform || props.preferredPlatform
  pending.value = {
    initialApp:
      options.defaultApp ||
      props.defaultCcsApp ||
      defaultCcSwitchApp(platform, 'claude'),
    allowedApps: options.allowedApps || props.allowedCcsApps,
  }
  emit('ccs-import-opened')
}
defineExpose({ requestFill, openCreateModal, openImportCcsModal })
</script>

<template>
  <section
    data-testid="docs-apikey-bar"
    class="dark:border-dark-700/80 dark:bg-dark-900 rounded-xl border border-slate-200/80 bg-white p-4 shadow-(--app-shadow-card) transition sm:p-5"
  >
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex min-w-[min(100%,260px)] flex-1 items-start gap-3">
        <span
          class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors"
          :class="
            key
              ? 'bg-primary/10 text-primary'
              : 'dark:bg-dark-800 bg-slate-100 text-slate-600 dark:text-slate-300'
          "
        >
          <Icon :name="key ? 'checkCircle' : 'key'" size="sm" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3
              class="inline-flex min-w-0 items-start gap-2 text-[15px] leading-snug font-semibold text-slate-950 dark:text-slate-50"
            >
              <span
                class="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                :class="key ? 'bg-emerald-500' : 'bg-amber-500'"
                aria-hidden="true"
              />
              <span>{{
                key
                  ? t('docs.agentSetup.keyBarReadyTitle')
                  : t('docs.agentSetup.keyBarEmptyTitle')
              }}</span>
            </h3>
            <span
              v-if="key && models.length > 0"
              data-testid="docs-apikey-models-badge"
              class="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11.5px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
            >
              {{
                t('docs.agentSetup.keyBarModelsLoaded', {
                  count: models.length,
                })
              }}
            </span>
            <span
              v-else-if="key && modelsLoading"
              class="dark:bg-dark-800 inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px] text-slate-500 dark:text-slate-400"
            >
              {{ t('docs.agentSetup.keyBarModelsLoading') }}
            </span>
          </div>
          <p
            class="mt-1 text-[13.5px] leading-6 text-slate-600 dark:text-slate-300"
          >
            {{
              key
                ? showCcsImport
                  ? t('docs.agentSetup.keyBarReadyDesc')
                  : t('docs.agentSetup.keyBarMobileReadyDesc')
                : showCcsImport
                  ? t('docs.agentSetup.keyBarEmptyDesc')
                  : t('docs.agentSetup.keyBarMobileEmptyDesc')
            }}
          </p>
        </div>
      </div>

      <!-- Top-right Action Bar: persistent primary 导入到 CCS CTA when enabled (hidden on mobile mode) -->
      <div
        v-if="showCcsImport || key"
        class="flex max-w-full flex-wrap items-center gap-2"
      >
        <template v-if="showCcsImport">
          <button
            v-if="key || isAuthenticated"
            type="button"
            data-testid="docs-apikey-import-ccs-btn"
            class="bg-primary text-inverted hover:bg-primary/90 inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium shadow-xs transition"
            @click="openImportCcsModal()"
          >
            <Icon name="bolt" size="xs" />
            <span>{{ t('docs.agentSetup.keyBarImportCcsBtn') }}</span>
          </button>
          <router-link
            v-else
            :to="{ path: '/login', query: { redirect: frame.dataset.route } }"
            data-testid="docs-apikey-import-ccs-btn"
            class="bg-primary text-inverted hover:bg-primary/90 inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium shadow-xs transition"
          >
            <Icon name="bolt" size="xs" />
            <span>{{ t('docs.agentSetup.keyBarImportCcsBtn') }}</span>
          </router-link>
        </template>

        <template v-if="key">
          <button
            v-if="isAuthenticated"
            type="button"
            data-testid="docs-apikey-create-btn"
            class="dark:border-dark-700 dark:bg-dark-950 dark:hover:bg-dark-800 inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:text-slate-200"
            @click="openCreateModal"
          >
            <Icon name="plus" size="xs" />
            <span>{{ t('docs.agentSetup.keyBarCreateNewBtn') }}</span>
          </button>
          <button
            type="button"
            data-testid="docs-apikey-toggle-mask"
            class="dark:border-dark-700 dark:bg-dark-950 dark:hover:bg-dark-800 inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:text-slate-200"
            @click="masked = !masked"
          >
            <Icon :name="masked ? 'eye' : 'eyeOff'" size="xs" />
            <span>{{
              masked
                ? t('docs.agentSetup.keyBarShowPlain')
                : t('docs.agentSetup.keyBarMaskDisplay')
            }}</span>
          </button>
          <button
            type="button"
            data-testid="docs-apikey-clear"
            class="dark:border-dark-700 dark:bg-dark-950 dark:hover:bg-dark-800 inline-flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300"
            @click="clearKey"
          >
            <Icon name="x" size="xs" />
            <span>{{ t('docs.agentSetup.keyBarClear') }}</span>
          </button>
        </template>
      </div>
    </div>

    <!-- Active key preview strip -->
    <div
      v-if="key"
      class="dark:border-dark-700/80 dark:bg-dark-950/75 mt-3.5 flex flex-col gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/75 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <span
          v-if="activeKeyName"
          class="dark:bg-dark-800 dark:ring-dark-700 shrink-0 rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200/80 ring-inset dark:text-slate-200"
        >
          {{ activeKeyName }}
        </span>
        <code
          class="min-w-0 font-mono text-[13px] break-all text-slate-900 sm:truncate dark:text-slate-100"
          data-testid="docs-apikey-display"
        >
          {{ masked ? maskedKeyText : key }}
        </code>
      </div>
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-2.5 sm:justify-end"
      >
        <span class="text-[11.5px] text-slate-500 dark:text-slate-400">
          {{ t('docs.agentSetup.keyBarLocalOnlyNote') }}
        </span>
        <button
          type="button"
          data-testid="docs-apikey-copy-btn"
          class="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-[13px] font-medium transition"
          :class="
            !showCcsImport
              ? 'bg-primary text-inverted hover:bg-primary/90 shadow-xs'
              : 'hover:border-primary/40 hover:bg-primary/10 hover:text-primary dark:border-dark-600 dark:bg-dark-800 border border-slate-200 bg-white text-slate-800 dark:text-slate-100'
          "
          @click="copyActiveKey"
        >
          <Icon :name="copiedKey ? 'check' : 'copy'" size="xs" />
          <span>{{
            copiedKey ? t('docs.copied') : t('docs.agentSetup.keyBarCopyKeyBtn')
          }}</span>
        </button>
      </div>
    </div>

    <div v-if="!key" class="mt-4 space-y-3">
      <div
        v-if="isAuthenticated"
        class="docs-key-actions flex flex-wrap items-center gap-2"
      >
        <TokenPicker
          v-model="selected"
          :options="options"
          :disabled="loading"
          :label="t('docs.agentSetup.keyBarSelectLabel')"
        />
        <button v-if="page > 1" type="button" @click="loadPage(page - 1)">
          {{ t('common.back') }}
        </button>
        <button
          v-if="page * 50 < total"
          type="button"
          @click="loadPage(page + 1)"
        >
          {{ t('common.next') }}
        </button>
        <button
          v-if="selectedToken"
          type="button"
          class="docs-key-action"
          :disabled="loading"
          @click="unlock()"
        >
          <Icon name="lock" size="xs" />{{
            t('docs.agentSetup.keyBarUnlockBtn')
          }}
        </button>
        <button type="button" class="docs-key-action" @click="openCreateModal">
          <Icon name="plus" size="xs" />{{
            t('docs.agentSetup.keyBarCreateNewBtn')
          }}
        </button>
        <router-link to="/keys" class="docs-key-manage">
          {{ t('docs.agentSetup.keyBarManageLink')
          }}<Icon name="arrowRight" size="xs" />
        </router-link>
      </div>
      <form class="relative" @submit.prevent="apply">
        <input
          ref="input"
          v-model="draft"
          type="password"
          autocomplete="off"
          class="border-default dark:bg-dark-950 h-10 w-full rounded-xl border bg-slate-50 px-3 font-mono text-[13px]"
          :class="{ 'pr-20': draft.trim() }"
          :placeholder="t('docs.agentSetup.keyBarPastePlaceholder')"
          :aria-label="t('docs.agentSetup.keyBarPastePlaceholder')"
        />
        <button
          v-if="draft.trim()"
          type="submit"
          class="text-primary absolute inset-y-0 right-3 text-sm"
        >
          {{ t('docs.agentSetup.keyBarApplyBtn') }}
        </button>
      </form>
      <button
        v-if="!isAuthenticated"
        type="button"
        class="docs-key-action"
        @click="openCreateModal"
      >
        {{ t('docs.agentSetup.keyBarLoginBtn') }}
      </button>
    </div>
    <CcsImport
      v-if="pending && key"
      v-bind="pending"
      :secret="key"
      :site-name="siteName"
      :models="models"
      :loading="modelsLoading"
      :failed="modelsFailed"
      @reload="reload++"
      @imported="emit('ccs-imported', $event)"
      @close="
        pending = null
        emit('ccs-import-cancelled')
      "
    />
  </section>
</template>
<style>
.docs-key-action,
.docs-key-manage {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 2.5rem;
  padding-inline: 0.75rem;
  font-size: 0.8125rem;
  white-space: nowrap;
}
.docs-key-action,
.docs-key-manage {
  border: 1px solid var(--ui-border);
  border-radius: 0.4rem;
  background: var(--ui-bg);
}
.docs-key-action:hover,
.docs-key-manage:hover {
  background: var(--ui-bg-elevated);
}
[data-testid='docs-apikey-import-ccs-btn'] {
  background: var(--ui-text-highlighted);
  color: var(--ui-bg);
}
</style>
