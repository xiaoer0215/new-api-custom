<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  CC_SWITCH_APPS,
  CC_SWITCH_APP_LABEL_KEYS,
  buildCcSwitchImportDeeplink,
  defaultCcSwitchModel,
  pickCcSwitchModel,
} from '@/utils/ccswitchImport'

import downloads from '../../src/lib/client-downloads.json'
import { settings, useClipboard } from './adapter.js'
import { siteUsageScript as usageScript } from './site-usage.js'

const props = defineProps({
  secret: String,
  siteName: String,
  initialApp: String,
  allowedApps: Array,
  models: Array,
  loading: Boolean,
  failed: Boolean,
})
const emit = defineEmits(['close', 'imported', 'reload'])
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const dialog = ref(null)
const apps = computed(() =>
  CC_SWITCH_APPS.filter(
    (id) => !props.allowedApps?.length || props.allowedApps.includes(id)
  )
)
const app = ref(
  apps.value.includes(props.initialApp) ? props.initialApp : apps.value[0]
)
const model = ref('')
const launched = ref(false)
const copied = ref(false)
watch(
  [app, () => props.models],
  () => {
    model.value = props.models.length
      ? pickCcSwitchModel(
          defaultCcSwitchModel(app.value),
          props.models,
          app.value
        )
      : ''
    launched.value = copied.value = false
  },
  { immediate: true }
)
watch(model, () => {
  launched.value = copied.value = false
})
const link = computed(() => {
  if (
    props.loading ||
    (['pi', 'mcode', 'kimi', 'dsh', 'omp'].includes(app.value) &&
      !model.value.trim())
  )
    return ''
  return buildCcSwitchImportDeeplink({
    baseUrl: location.origin,
    providerName: props.siteName,
    apiKey: props.secret,
    app: app.value,
    model: model.value.trim(),
    usageScript,
  })
})
async function copyLink() {
  copied.value = await copyToClipboard(link.value)
  if (copied.value)
    emit('imported', {
      app: app.value,
      model: model.value.trim(),
      deeplink: link.value,
    })
}
function launch() {
  launched.value = true
}
function finishLaunch() {
  if (!launched.value) return
  launched.value = false
  emit('imported', {
    app: app.value,
    model: model.value.trim(),
    deeplink: link.value,
  })
  emit('close')
}
function visibilityChanged() {
  if (document.hidden) finishLaunch()
}
onMounted(() => {
  dialog.value.showModal()
  window.addEventListener('blur', finishLaunch)
  document.addEventListener('visibilitychange', visibilityChanged)
})
onUnmounted(() => {
  window.removeEventListener('blur', finishLaunch)
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<template>
  <dialog
    ref="dialog"
    class="docs-ccs-dialog"
    aria-labelledby="ccs-import-title"
    @cancel.prevent="emit('close')"
  >
    <h2 id="ccs-import-title">{{ t('keys.ccsImport.title') }}</h2>
    <p>{{ t('keys.ccsImport.description') }}</p>
    <label for="ccs-import-platform">{{ t('keys.ccsImport.platform') }}</label>
    <select id="ccs-import-platform" v-model="app">
      <option v-for="id in apps" :key="id" :value="id">
        {{ t('keys.ccsImport.' + CC_SWITCH_APP_LABEL_KEYS[id]) }}
      </option>
    </select>
    <div class="flex items-center justify-between">
      <label for="ccs-import-model">{{ t('keys.ccsImport.model') }}</label>
      <button
        type="button"
        class="text-primary"
        :disabled="loading"
        @click="emit('reload')"
      >
        {{
          t(
            failed ? 'keys.ccsImport.modelRetry' : 'keys.ccsImport.modelRefresh'
          )
        }}
      </button>
    </div>
    <select
      v-if="models.length || loading"
      id="ccs-import-model"
      v-model="model"
      :disabled="loading"
    >
      <option value="">
        {{
          t(
            loading
              ? 'keys.ccsImport.modelLoading'
              : 'keys.ccsImport.modelPlaceholder'
          )
        }}
      </option>
      <option v-for="id in models" :key="id">{{ id }}</option>
    </select>
    <input
      v-else
      id="ccs-import-model"
      v-model="model"
      :placeholder="t('keys.ccsImport.modelPlaceholder')"
    />
    <p aria-live="polite">
      {{
        t(
          loading
            ? 'keys.ccsImport.modelLoading'
            : failed
              ? 'keys.ccsImport.modelLoadFailed'
              : models.length
                ? 'keys.ccsImport.modelLoadedHint'
                : 'keys.ccsImport.modelEmpty',
          { count: models.length }
        )
      }}
    </p>
    <div v-if="launched" class="space-y-2">
      <p>{{ t('keys.ccsImport.fallbackHint') }}</p>
      <div class="text-primary flex flex-wrap gap-3">
        <a :href="link">{{ t('keys.ccsImport.retryOpen') }}</a>
        <button type="button" @click="copyLink">
          {{
            t(
              copied
                ? 'keys.ccsImport.deeplinkCopied'
                : 'keys.ccsImport.copyDeeplink'
            )
          }}
        </button>
        <a
          v-if="settings.showClientDownloads"
          :href="downloads.ccSwitch"
          target="_blank"
          rel="noopener noreferrer"
          >{{ t('keys.ccsImport.downloadApp') }}</a
        >
      </div>
    </div>
    <footer>
      <button type="button" @click="emit('close')">
        {{ t('common.cancel') }}
      </button>
      <a v-if="link" class="docs-ccs-confirm" :href="link" @click="launch">{{
        t('common.import')
      }}</a>
      <button v-else class="docs-ccs-confirm" disabled>
        {{ t('common.import') }}
      </button>
    </footer>
  </dialog>
</template>

<style>
.docs-ccs-dialog {
  margin: auto;
  width: min(28rem, calc(100% - 2rem));
  max-height: 90dvh;
  overflow: auto;
  border: 1px solid var(--ui-border);
  border-radius: 0.65rem;
  padding: 1.5rem;
  background: var(--ui-bg);
  color: var(--ui-text);
  font-size: 0.875rem;
}
.docs-ccs-dialog::backdrop {
  background: rgb(0 0 0 / 42%);
}
.docs-ccs-dialog h2 {
  font-size: 1.125rem;
  font-weight: 650;
}
.docs-ccs-dialog p {
  margin: 0.5rem 0 1rem;
  color: var(--ui-text-muted);
}
.docs-ccs-dialog select,
.docs-ccs-dialog input {
  display: block;
  width: 100%;
  padding: 0.6rem;
  border: 1px solid var(--ui-border);
  background: var(--ui-bg);
  border-radius: 0.35rem;
  margin: 0.35rem 0 1rem;
}
.docs-ccs-dialog footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 1.25rem;
}
.docs-ccs-dialog footer > * {
  border: 1px solid var(--ui-border);
  border-radius: 0.375rem;
  padding: 0.5rem 0.9rem;
}
.docs-ccs-confirm {
  background: var(--ui-text-highlighted);
  color: var(--ui-bg);
}
.docs-ccs-dialog :disabled {
  opacity: 0.5;
}
</style>
