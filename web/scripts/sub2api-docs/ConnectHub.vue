<template>
  <main class="connect-page">
    <div
      class="connect-hub flex w-full min-w-0 flex-col gap-7 pt-1 pb-10 sm:gap-8"
      data-testid="connect-hub-view"
    >
      <!-- ==================== MAGPIE HUB (/connect/magpie) ==================== -->
      <template v-if="viewMode === 'magpie'">
        <header class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="border-default bg-elevated/80 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
              >
                <img
                  :src="guideIcon('magpie')"
                  alt=""
                  class="docs-agent-mark"
                />
              </span>
              <h1
                class="text-highlighted min-w-0 text-[26px] leading-tight font-semibold tracking-[-0.025em] sm:text-[28px]"
              >
                {{ t('connectHub.magpie.title') }}
              </h1>
            </div>
            <a
              v-if="settings.showClientDownloads"
              :href="MAGPIE_DOWNLOAD_URL"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="connect-magpie-official"
              class="text-muted hover:bg-elevated hover:text-highlighted inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13.5px] font-medium transition-colors"
            >
              <span>{{ t('connectHub.officialWebsite') }}</span>
              <Icon
                name="externalLink"
                size="xs"
                class="size-3.5"
                aria-hidden="true"
              />
            </a>
          </div>
          <p class="text-muted max-w-2xl text-[14.5px] leading-7">
            {{ t('connectHub.magpie.subtitle', { siteName }) }}
          </p>
        </header>

        <aside
          v-if="noBalance"
          class="border-default rounded-xl border p-3 text-sm"
        >
          {{ t('connectHub.lowBalance.prefix', { balance: '0' })
          }}{{
            t('connectHub.lowBalance.suffix', {
              target: t('connectHub.magpie.title'),
            })
          }}
          <router-link to="/wallet" class="text-primary">{{
            t('connectHub.lowBalance.recharge')
          }}</router-link>
        </aside>

        <!-- Primary One-Click Magpie Import Card -->
        <section
          data-testid="connect-magpie-card"
          class="border-default bg-default rounded-2xl border p-5 shadow-(--app-shadow-card) sm:p-6"
        >
          <div
            class="flex flex-col gap-4"
            :class="
              hasLiveKey ? 'sm:flex-row sm:items-center sm:justify-between' : ''
            "
          >
            <div class="min-w-0 flex-1 break-words">
              <div class="flex flex-wrap items-center gap-2.5">
                <img
                  :src="guideIcon('magpie')"
                  alt=""
                  class="connect-inline-mark"
                />
                <h2 class="text-highlighted text-[16px] font-semibold">
                  {{ t('connectHub.magpie.cardTitle') }}
                </h2>
                <span
                  v-if="hasLiveKey"
                  color="success"
                  variant="subtle"
                  size="xs"
                  data-testid="connect-magpie-key-ready"
                >
                  {{ activeKeyName || t('connectHub.agent.keyStatusReady') }}
                </span>
              </div>
              <p class="text-muted mt-2 text-[13.5px] leading-6">
                {{ t('connectHub.magpie.cardDesc', { siteName }) }}
              </p>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-2.5">
              <a
                v-if="hasLiveKey && magpieAppDeeplink"
                :href="magpieAppDeeplink"
                data-testid="connect-magpie-import-link"
                class="bg-inverted text-inverted focus-visible:outline-primary inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-5 text-[13.5px] font-medium transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
                @click="
                  onExternalDeeplinkClick(
                    'magpie',
                    magpieAppDeeplink,
                    magpieWebFallbackUrl
                  )
                "
              >
                <span>{{ t('connectHub.magpie.importBtn') }}</span>
              </a>
              <template v-else>
                <button
                  type="button"
                  color="neutral"
                  variant="solid"
                  size="md"
                  class="bg-inverted text-inverted min-h-10 rounded-full px-5 font-medium hover:opacity-90"
                  data-testid="connect-magpie-create-key"
                  @click="startCreateOrUnlock('magpie')"
                >
                  {{
                    hasSealedSelectableKey
                      ? t('connectHub.magpie.unlockAndImportBtn')
                      : t('connectHub.magpie.createAndImportBtn')
                  }}
                </button>
                <a
                  v-if="magpieAppDeeplinkNoKey"
                  :href="magpieAppDeeplinkNoKey"
                  data-testid="connect-magpie-import-nokey"
                  class="border-default bg-default text-muted hover:bg-elevated hover:text-highlighted inline-flex min-h-10 items-center justify-center rounded-xl border px-4 text-[13px] font-medium transition-colors"
                  @click="
                    onExternalDeeplinkClick(
                      'magpie',
                      magpieAppDeeplinkNoKey,
                      magpieWebFallbackUrlNoKey
                    )
                  "
                >
                  {{ t('connectHub.magpie.importWithoutKeyBtn') }}
                </a>
              </template>
            </div>
          </div>

          <!-- Inline Key Controls when user already has keys or wants to switch -->
          <div
            v-if="userKeys.length > 0 || hasLiveKey"
            class="border-default/70 mt-4 flex flex-wrap items-center gap-2 border-t pt-3.5 text-xs"
          >
            <div
              v-if="userKeys.length > 0"
              class="w-full min-w-0 sm:w-auto sm:max-w-md sm:min-w-[180px] sm:flex-1"
            >
              <TokenPicker
                :model-value="selectedKeyId"
                :options="userKeys"
                :label="t('connectHub.agent.selectKeyBtn')"
                @update:model-value="onSelectKeyPicked"
              />
            </div>
            <button
              type="button"
              v-if="selectedUserKey && !isSelectedKeyUnlocked"
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-lock-open"
              class="rounded-xl"
              data-testid="connect-unlock-key-btn"
              @click="openUnlockDialog"
            >
              {{ t('connectHub.agent.unlockKeyBtn') }}
            </button>
            <button
              type="button"
              color="neutral"
              variant="ghost"
              size="sm"
              icon="i-lucide-plus"
              class="rounded-xl"
              data-testid="connect-create-key-secondary"
              @click="openCreateModal"
            >
              {{ t('connectHub.agent.createKeyBtn') }}
            </button>
          </div>

          <p
            v-if="settings.showClientDownloads"
            class="text-dimmed mt-3.5 text-[12.5px] leading-5"
          >
            <span>{{ t('connectHub.magpie.browserPromptPrefix') }}</span>
            {{ ' ' }}
            <a
              :href="MAGPIE_DOWNLOAD_URL"
              target="_blank"
              rel="noopener noreferrer"
              class="text-toned decoration-default hover:text-highlighted font-medium underline underline-offset-4 transition-colors"
            >
              {{ t('connectHub.magpie.downloadLink') }}
            </a>
          </p>

          <!-- Calm fallback notice when magpie:// did not trigger focus loss -->
          <div
            v-if="fallbackNotice?.tool === 'magpie' && fallbackNotice.deeplink"
            data-testid="connect-magpie-fallback"
            class="border-primary/25 bg-primary/8 text-default mt-4 space-y-2.5 rounded-xl border p-3.5 text-xs"
          >
            <p class="text-toned leading-5">
              {{ t('connectHub.magpie.fallbackHint') }}
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <a
                :href="fallbackNotice.deeplink"
                data-testid="connect-magpie-retry"
                class="border-default bg-default text-highlighted hover:bg-elevated inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors"
                @click="
                  onExternalDeeplinkClick(
                    'magpie',
                    fallbackNotice.deeplink,
                    fallbackNotice.webUrl
                  )
                "
              >
                <Icon
                  name="refresh"
                  size="xs"
                  class="size-3"
                  aria-hidden="true"
                />
                <span>{{ t('connectHub.magpie.retryOpen') }}</span>
              </a>
              <button
                type="button"
                color="neutral"
                variant="soft"
                size="xs"
                :icon="
                  copiedId === 'magpie-deeplink'
                    ? 'i-lucide-check'
                    : 'i-lucide-copy'
                "
                @click="copyText('magpie-deeplink', fallbackNotice.deeplink)"
              >
                {{
                  copiedId === 'magpie-deeplink'
                    ? t('connectHub.magpie.deeplinkCopied')
                    : t('connectHub.magpie.copyDeeplink')
                }}
              </button>
              <a
                v-if="fallbackNotice.webUrl"
                :href="fallbackNotice.webUrl"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="connect-magpie-web-fallback"
                class="border-default bg-default text-toned hover:bg-elevated hover:text-highlighted inline-flex min-h-8 items-center gap-1 rounded-lg border px-3 text-xs font-medium transition-colors"
              >
                <span>{{ t('connectHub.magpie.openWebImport') }}</span>
                <Icon
                  name="externalLink"
                  size="xs"
                  class="size-3"
                  aria-hidden="true"
                />
              </a>
            </div>
          </div>
        </section>

        <!-- Agent Grid -->
        <section class="space-y-4">
          <div>
            <h2
              class="text-highlighted text-[17px] font-semibold tracking-[-0.015em]"
            >
              {{ t('connectHub.magpie.agentsSectionTitle') }}
            </h2>
            <p class="text-muted mt-1 text-[13.5px] leading-6">
              {{ t('connectHub.magpie.agentsSectionDesc') }}
            </p>
          </div>
          <ConnectAgentGrid :items="agentCards" preferred-tool="magpie" />
        </section>
      </template>

      <!-- ==================== CC SWITCH HUB (/connect/cc-switch) ==================== -->
      <template v-else-if="viewMode === 'cc-switch' && !hideCcsImport">
        <header class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="border-default bg-elevated/80 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
              >
                <img
                  :src="guideIcon('cc-switch')"
                  alt=""
                  class="docs-agent-mark"
                />
              </span>
              <h1
                class="text-highlighted min-w-0 text-[26px] leading-tight font-semibold tracking-[-0.025em] sm:text-[28px]"
              >
                {{ t('connectHub.ccSwitch.title') }}
              </h1>
            </div>
            <a
              v-if="settings.showClientDownloads"
              :href="ccSwitchDownloadUrl"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="connect-ccs-official"
              class="text-muted hover:bg-elevated hover:text-highlighted inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13.5px] font-medium transition-colors"
            >
              <span>{{ t('connectHub.officialWebsite') }}</span>
              <Icon
                name="externalLink"
                size="xs"
                class="size-3.5"
                aria-hidden="true"
              />
            </a>
          </div>
          <p class="text-muted max-w-2xl text-[14.5px] leading-7">
            {{ t('connectHub.ccSwitch.subtitle') }}
          </p>
        </header>

        <aside
          v-if="noBalance"
          class="border-default rounded-xl border p-3 text-sm"
        >
          {{ t('connectHub.lowBalance.prefix', { balance: '0' })
          }}{{
            t('connectHub.lowBalance.suffix', {
              target: t('connectHub.ccSwitch.title'),
            })
          }}
          <router-link to="/wallet" class="text-primary">{{
            t('connectHub.lowBalance.recharge')
          }}</router-link>
        </aside>

        <!-- Direct CC Switch One-Click Import Card (extracted from API Keys CcsImportModal) -->
        <section
          data-testid="connect-ccs-quick-card"
          class="border-default bg-default rounded-2xl border p-5 shadow-(--app-shadow-card) sm:p-6"
        >
          <div
            class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div class="min-w-0 flex-1 break-words">
              <div class="flex flex-wrap items-center gap-2.5">
                <img
                  :src="guideIcon('cc-switch')"
                  alt=""
                  class="connect-inline-mark"
                />
                <h2 class="text-highlighted text-[16px] font-semibold">
                  {{ t('connectHub.ccSwitch.quickImportTitle') }}
                </h2>
                <span
                  v-if="hasLiveKey"
                  color="success"
                  variant="subtle"
                  size="xs"
                  data-testid="connect-ccs-key-ready"
                >
                  {{ activeKeyName || t('connectHub.agent.keyStatusReady') }}
                </span>
              </div>
              <p class="text-muted mt-2 text-[13.5px] leading-6">
                {{ t('connectHub.ccSwitch.quickImportDesc') }}
              </p>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                color="neutral"
                variant="solid"
                size="md"
                class="bg-inverted text-inverted min-h-10 rounded-full px-5 font-medium hover:opacity-90"
                data-testid="connect-ccs-hub-import-btn"
                @click="openCcsImportModal"
              >
                {{
                  hasLiveKey
                    ? t('connectHub.ccSwitch.quickImportBtn')
                    : hasSealedSelectableKey
                      ? t('connectHub.ccSwitch.quickImportUnlockBtn')
                      : t('connectHub.ccSwitch.quickImportCreateBtn')
                }}
              </button>
            </div>
          </div>

          <div
            v-if="userKeys.length > 0 || hasLiveKey"
            class="border-default/70 mt-4 flex flex-wrap items-center gap-2 border-t pt-3.5 text-xs"
          >
            <div
              v-if="userKeys.length > 0"
              class="w-full min-w-0 sm:w-auto sm:max-w-md sm:min-w-[180px] sm:flex-1"
            >
              <TokenPicker
                :model-value="selectedKeyId"
                :options="userKeys"
                :label="t('connectHub.agent.selectKeyBtn')"
                @update:model-value="onSelectKeyPicked"
              />
            </div>
            <button
              type="button"
              v-if="selectedUserKey && !isSelectedKeyUnlocked"
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-lock-open"
              class="rounded-xl"
              data-testid="connect-ccs-unlock-key-btn"
              @click="openUnlockDialog"
            >
              {{ t('connectHub.agent.unlockKeyBtn') }}
            </button>
            <button
              type="button"
              color="neutral"
              variant="ghost"
              size="sm"
              icon="i-lucide-plus"
              class="rounded-xl"
              data-testid="connect-ccs-create-key-secondary"
              @click="openCreateModal"
            >
              {{ t('connectHub.agent.createKeyBtn') }}
            </button>
          </div>

          <p
            v-if="settings.showClientDownloads"
            class="text-dimmed mt-3.5 text-[12.5px] leading-5"
          >
            <span>{{ t('connectHub.ccSwitch.browserPromptPrefix') }}</span>
            {{ ' ' }}
            <a
              :href="ccSwitchDownloadUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="text-toned decoration-default hover:text-highlighted font-medium underline underline-offset-4 transition-colors"
            >
              {{ t('connectHub.ccSwitch.downloadLink') }}
            </a>
          </p>
        </section>

        <section class="space-y-4">
          <div>
            <h2
              class="text-highlighted text-[17px] font-semibold tracking-[-0.015em]"
            >
              {{ t('connectHub.ccSwitch.selectAgentTitle') }}
            </h2>
            <p class="text-muted mt-1 text-[13.5px] leading-6">
              {{ t('connectHub.ccSwitch.selectAgentDesc') }}
            </p>
          </div>
          <ConnectAgentGrid :items="agentCards" preferred-tool="cc-switch" />
        </section>
      </template>

      <!-- ==================== AGENT STEP-BY-STEP GUIDE (/connect/:agent) ==================== -->
      <template v-else-if="activeAgent">
        <header class="space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="border-default bg-elevated/80 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
              >
                <img
                  :src="
                    guideIcon(
                      activeVariantId === 'claude-desktop'
                        ? 'claude-desktop'
                        : activeAgent.id
                    )
                  "
                  alt=""
                  class="docs-agent-mark"
                />
              </span>
              <h1
                class="text-highlighted min-w-0 text-[24px] leading-tight font-semibold tracking-[-0.025em] sm:text-[28px]"
              >
                {{ activeAgent.name }}
              </h1>
            </div>
            <a
              :href="activeAgent.officialDocsUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="text-muted hover:bg-elevated hover:text-highlighted inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13.5px] font-medium transition-colors"
            >
              <span>{{ t('connectHub.officialWebsite') }}</span>
              <Icon
                name="externalLink"
                size="xs"
                class="size-3.5"
                aria-hidden="true"
              />
            </a>
          </div>
          <p class="text-muted max-w-2xl text-[14.5px] leading-7">
            {{ activeAgent.description }}
          </p>

          <!-- Optional Variant Toggle (e.g. Claude Code | Claude Desktop) -->
          <div
            v-if="activeAgent.variants && activeAgent.variants.length > 1"
            role="tablist"
            :aria-label="activeAgent.name"
            class="border-default bg-muted/70 inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1"
            data-testid="connect-variant-tabs"
          >
            <button
              v-for="variant in activeAgent.variants"
              :key="variant.id"
              type="button"
              role="tab"
              :data-testid="`connect-variant-${variant.id}`"
              :aria-selected="activeVariantId === variant.id"
              class="min-h-8 rounded-lg px-3.5 text-[13px] font-medium transition-colors"
              :class="
                activeVariantId === variant.id
                  ? 'bg-default text-highlighted ring-default shadow-2xs ring-1 ring-inset'
                  : 'text-muted hover:text-highlighted'
              "
              @click="selectVariant(variant.id)"
            >
              {{ variant.label }}
            </button>
          </div>
        </header>

        <aside
          v-if="noBalance"
          class="border-default rounded-xl border p-3 text-sm"
        >
          {{ t('connectHub.lowBalance.prefix', { balance: '0' })
          }}{{
            t('connectHub.lowBalance.suffix', { target: activeVariantLabel })
          }}
          <router-link to="/wallet" class="text-primary">{{
            t('connectHub.lowBalance.recharge')
          }}</router-link>
        </aside>

        <!-- 3-Step Vertical Numbered Walkthrough -->
        <ol class="space-y-8" data-testid="connect-agent-steps">
          <!-- Step 1: Install -->
          <li
            class="grid grid-cols-1 gap-3 sm:grid-cols-[2rem_minmax(0,1fr)] sm:gap-4"
          >
            <span
              class="border-default bg-elevated text-toned flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold tabular-nums"
              aria-hidden="true"
            >
              1
            </span>
            <div class="min-w-0 space-y-3">
              <div>
                <h2 class="text-highlighted text-[16px] font-semibold">
                  {{
                    t('connectHub.agent.step1Title', {
                      name: activeVariantLabel,
                    })
                  }}
                </h2>
                <p class="text-muted mt-1 text-[13.5px] leading-6">
                  {{ t('connectHub.agent.step1Desc') }}
                </p>
              </div>

              <div
                class="border-default bg-default overflow-hidden rounded-2xl border shadow-(--app-shadow-card)"
              >
                <div
                  class="border-default bg-muted/50 flex items-center justify-between gap-2 border-b px-3 py-2"
                >
                  <div
                    class="scrollbar-hide flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
                    role="tablist"
                  >
                    <button
                      v-for="tab in activeInstallTabs"
                      :key="tab.id"
                      type="button"
                      role="tab"
                      :data-testid="`connect-install-tab-${tab.id}`"
                      :aria-selected="activeInstallTab.id === tab.id"
                      class="shrink-0 rounded-lg px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors"
                      :class="
                        activeInstallTab.id === tab.id
                          ? 'bg-default text-highlighted ring-default ring-1 ring-inset'
                          : 'text-muted hover:text-highlighted'
                      "
                      @click="activeInstallTabId = tab.id"
                    >
                      {{ tab.label }}
                    </button>
                  </div>
                  <button
                    type="button"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    class="shrink-0"
                    :icon="
                      copiedId === 'install-cmd'
                        ? 'i-lucide-check'
                        : 'i-lucide-copy'
                    "
                    :aria-label="
                      copiedId === 'install-cmd'
                        ? t('common.copied')
                        : t('common.copy')
                    "
                    data-testid="connect-copy-install"
                    @click="copyText('install-cmd', installCommand)"
                  >
                    <span class="hidden sm:inline">{{
                      copiedId === 'install-cmd'
                        ? t('common.copied')
                        : t('common.copy')
                    }}</span>
                  </button>
                </div>
                <pre
                  class="text-highlighted max-w-full overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-6"
                ><code>{{ installCommand }}</code></pre>
              </div>
              <p v-if="activeInstallHint" class="text-muted text-xs leading-5">
                {{ activeInstallHint }}
              </p>
            </div>
          </li>

          <!-- Step 2: Connect via CC Switch / magpie OR Manual -->
          <li
            class="grid grid-cols-1 gap-3 sm:grid-cols-[2rem_minmax(0,1fr)] sm:gap-4"
          >
            <span
              class="border-default bg-elevated text-toned flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold tabular-nums"
              aria-hidden="true"
            >
              2
            </span>
            <div class="min-w-0 space-y-4">
              <div>
                <h2 class="text-highlighted text-[16px] font-semibold">
                  {{
                    t('connectHub.agent.step2Title', {
                      name: activeVariantLabel,
                      siteName,
                    })
                  }}
                </h2>
                <p class="text-muted mt-1 text-[13.5px] leading-6">
                  <span>{{
                    t('connectHub.agent.step2Desc', {
                      name: activeVariantLabel,
                    })
                  }}</span>
                  {{ ' ' }}
                  <router-link
                    to="/keys"
                    class="text-highlighted decoration-default hover:text-primary font-medium underline underline-offset-4 transition-colors"
                  >
                    {{ t('connectHub.manageInApiKeys') }}
                  </router-link>
                </p>
              </div>

              <!-- Compact Key Selector Bar for Step 2 when user already has keys -->
              <div
                v-if="userKeys.length > 0 || hasLiveKey"
                data-testid="connect-agent-key-bar"
                class="border-default/80 bg-muted/35 flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5 text-xs"
              >
                <div
                  v-if="userKeys.length > 0"
                  class="w-full min-w-0 sm:w-auto sm:max-w-md sm:min-w-[180px] sm:flex-1"
                >
                  <TokenPicker
                    :model-value="selectedKeyId"
                    :options="userKeys"
                    :label="t('connectHub.agent.selectKeyBtn')"
                    @update:model-value="onSelectKeyPicked"
                  />
                </div>
                <span
                  v-if="hasLiveKey"
                  color="success"
                  variant="subtle"
                  size="xs"
                  class="shrink-0"
                  data-testid="connect-agent-key-ready"
                >
                  {{ activeKeyName || t('connectHub.agent.keyStatusReady') }}
                </span>
                <button
                  type="button"
                  v-if="selectedUserKey && !isSelectedKeyUnlocked"
                  color="neutral"
                  variant="outline"
                  size="xs"
                  icon="i-lucide-lock-open"
                  class="shrink-0 rounded-xl"
                  data-testid="connect-unlock-key-btn"
                  @click="openUnlockDialog"
                >
                  {{ t('connectHub.agent.unlockKeyBtn') }}
                </button>
                <button
                  type="button"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  icon="i-lucide-plus"
                  class="shrink-0 rounded-xl"
                  data-testid="connect-create-key-secondary"
                  @click="openCreateModal"
                >
                  {{ t('connectHub.agent.createKeyBtn') }}
                </button>
              </div>

              <!-- Tool Toggle: CC Switch | magpie -->
              <div
                v-if="!hideCcsImport"
                role="tablist"
                class="border-default bg-muted/70 inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1"
                data-testid="connect-tool-tabs"
              >
                <button
                  type="button"
                  role="tab"
                  data-testid="connect-tool-cc-switch"
                  :aria-selected="activeTool === 'cc-switch'"
                  class="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-medium transition-colors"
                  :class="
                    activeTool === 'cc-switch'
                      ? 'bg-default text-highlighted ring-default shadow-2xs ring-1 ring-inset'
                      : 'text-muted hover:text-highlighted'
                  "
                  @click="
                    router.replace({
                      query: { ...route.query, tool: 'cc-switch' },
                    })
                  "
                >
                  <img
                    :src="guideIcon('cc-switch')"
                    alt=""
                    class="connect-inline-mark"
                  />
                  <span>CC Switch</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="connect-tool-magpie"
                  :aria-selected="activeTool === 'magpie'"
                  class="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-medium transition-colors"
                  :class="
                    activeTool === 'magpie'
                      ? 'bg-default text-highlighted ring-default shadow-2xs ring-1 ring-inset'
                      : 'text-muted hover:text-highlighted'
                  "
                  @click="
                    router.replace({
                      query: { ...route.query, tool: 'magpie' },
                    })
                  "
                >
                  <img
                    :src="guideIcon('magpie')"
                    alt=""
                    class="connect-inline-mark"
                  />
                  <span>magpie</span>
                </button>
              </div>

              <!-- One-Click Tool Card -->
              <div
                data-testid="connect-tool-card"
                class="border-default bg-default rounded-2xl border p-5 shadow-(--app-shadow-card)"
              >
                <template v-if="activeTool === 'cc-switch' && !hideCcsImport">
                  <div
                    class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
                  >
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-2.5">
                        <img
                          :src="guideIcon('cc-switch')"
                          alt=""
                          class="connect-inline-mark"
                        />
                        <h3 class="text-highlighted text-[15px] font-semibold">
                          {{ t('connectHub.ccSwitch.cardTitle') }}
                        </h3>
                      </div>
                      <p class="text-muted mt-2 text-[13.5px] leading-6">
                        {{
                          t('connectHub.ccSwitch.cardDesc', {
                            siteName,
                            agent: activeVariantLabel,
                          })
                        }}
                      </p>
                    </div>
                    <div class="flex shrink-0 flex-wrap items-center gap-2">
                      <a
                        v-if="
                          hasLiveKey &&
                          directCcSwitchDeeplink &&
                          !activeRequiresModelInCcs
                        "
                        :href="directCcSwitchDeeplink"
                        data-testid="connect-ccs-import-link"
                        class="bg-inverted text-inverted focus-visible:outline-primary inline-flex min-h-10 items-center justify-center rounded-full px-5 text-[13.5px] font-medium transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
                        @click="
                          onExternalDeeplinkClick(
                            'cc-switch',
                            directCcSwitchDeeplink
                          )
                        "
                      >
                        {{
                          t('connectHub.ccSwitch.importToAgentBtn', {
                            agent: activeVariantLabel,
                          })
                        }}
                      </a>
                      <button
                        type="button"
                        v-else-if="hasLiveKey"
                        color="neutral"
                        variant="solid"
                        size="md"
                        class="bg-inverted text-inverted min-h-10 rounded-full px-5 font-medium hover:opacity-90"
                        data-testid="connect-ccs-open-modal"
                        @click="openCcsImportModal"
                      >
                        {{
                          t('connectHub.ccSwitch.importToAgentBtn', {
                            agent: activeVariantLabel,
                          })
                        }}
                      </button>
                      <button
                        type="button"
                        v-else
                        color="neutral"
                        variant="solid"
                        size="md"
                        class="bg-inverted text-inverted min-h-10 rounded-full px-5 font-medium hover:opacity-90"
                        data-testid="connect-ccs-create-key"
                        @click="startCreateOrUnlock('cc-switch')"
                      >
                        {{
                          hasSealedSelectableKey
                            ? t('connectHub.agent.unlockKeyBtn')
                            : t('connectHub.ccSwitch.createAndImportBtn')
                        }}
                      </button>
                      <button
                        type="button"
                        v-if="hasLiveKey && !activeRequiresModelInCcs"
                        color="neutral"
                        variant="ghost"
                        size="sm"
                        class="rounded-xl"
                        data-testid="connect-ccs-pick-model"
                        @click="openCcsImportModal"
                      >
                        {{ t('connectHub.ccSwitch.chooseModelBtn') }}
                      </button>
                    </div>
                  </div>

                  <p
                    v-if="settings.showClientDownloads"
                    class="text-dimmed mt-3.5 text-[12.5px] leading-5"
                  >
                    <span>{{
                      t('connectHub.ccSwitch.browserPromptPrefix')
                    }}</span>
                    {{ ' ' }}
                    <a
                      :href="ccSwitchDownloadUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-toned decoration-default hover:text-highlighted font-medium underline underline-offset-4 transition-colors"
                    >
                      {{ t('connectHub.ccSwitch.downloadLink') }}
                    </a>
                  </p>

                  <div
                    v-if="
                      fallbackNotice?.tool === 'cc-switch' &&
                      fallbackNotice.deeplink
                    "
                    data-testid="connect-ccs-fallback"
                    class="border-primary/25 bg-primary/8 text-default mt-4 space-y-2.5 rounded-xl border p-3.5 text-xs"
                  >
                    <p class="text-toned leading-5">
                      {{ t('connectHub.ccSwitch.fallbackHint') }}
                    </p>
                    <div class="flex flex-wrap items-center gap-2">
                      <a
                        :href="fallbackNotice.deeplink"
                        class="border-default bg-default text-highlighted hover:bg-elevated inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors"
                        @click="
                          onExternalDeeplinkClick(
                            'cc-switch',
                            fallbackNotice.deeplink
                          )
                        "
                      >
                        <Icon
                          name="refresh"
                          size="xs"
                          class="size-3"
                          aria-hidden="true"
                        />
                        <span>{{ t('connectHub.ccSwitch.retryOpen') }}</span>
                      </a>
                      <button
                        type="button"
                        color="neutral"
                        variant="soft"
                        size="xs"
                        :icon="
                          copiedId === 'ccs-deeplink'
                            ? 'i-lucide-check'
                            : 'i-lucide-copy'
                        "
                        @click="
                          copyText('ccs-deeplink', fallbackNotice.deeplink)
                        "
                      >
                        {{
                          copiedId === 'ccs-deeplink'
                            ? t('connectHub.ccSwitch.deeplinkCopied')
                            : t('connectHub.ccSwitch.copyDeeplink')
                        }}
                      </button>
                    </div>
                  </div>
                </template>

                <template v-else>
                  <div
                    class="flex flex-col gap-4"
                    :class="
                      hasLiveKey
                        ? 'sm:flex-row sm:items-center sm:justify-between'
                        : ''
                    "
                  >
                    <div class="min-w-0 flex-1 break-words">
                      <div class="flex items-center gap-2.5">
                        <img
                          :src="guideIcon('magpie')"
                          alt=""
                          class="connect-inline-mark"
                        />
                        <h3 class="text-highlighted text-[15px] font-semibold">
                          {{ t('connectHub.magpie.cardTitle') }}
                        </h3>
                      </div>
                      <p class="text-muted mt-2 text-[13.5px] leading-6">
                        {{ t('connectHub.magpie.cardDesc', { siteName }) }}
                      </p>
                    </div>
                    <div class="flex shrink-0 flex-wrap items-center gap-2.5">
                      <a
                        v-if="hasLiveKey && magpieAppDeeplink"
                        :href="magpieAppDeeplink"
                        data-testid="connect-agent-magpie-link"
                        class="bg-inverted text-inverted focus-visible:outline-primary inline-flex min-h-10 items-center justify-center rounded-full px-5 text-[13.5px] font-medium transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
                        @click="
                          onExternalDeeplinkClick(
                            'magpie',
                            magpieAppDeeplink,
                            magpieWebFallbackUrl
                          )
                        "
                      >
                        {{ t('connectHub.magpie.importBtn') }}
                      </a>
                      <template v-else>
                        <button
                          type="button"
                          color="neutral"
                          variant="solid"
                          size="md"
                          class="bg-inverted text-inverted min-h-10 rounded-full px-5 font-medium hover:opacity-90"
                          data-testid="connect-agent-magpie-create"
                          @click="startCreateOrUnlock('magpie')"
                        >
                          {{
                            hasSealedSelectableKey
                              ? t('connectHub.magpie.unlockAndImportBtn')
                              : t('connectHub.magpie.createAndImportBtn')
                          }}
                        </button>
                        <a
                          v-if="magpieAppDeeplinkNoKey"
                          :href="magpieAppDeeplinkNoKey"
                          class="border-default bg-default text-muted hover:bg-elevated hover:text-highlighted inline-flex min-h-10 items-center justify-center rounded-xl border px-4 text-[13px] font-medium transition-colors"
                          @click="
                            onExternalDeeplinkClick(
                              'magpie',
                              magpieAppDeeplinkNoKey,
                              magpieWebFallbackUrlNoKey
                            )
                          "
                        >
                          {{ t('connectHub.magpie.importWithoutKeyBtn') }}
                        </a>
                      </template>
                    </div>
                  </div>
                  <p
                    v-if="settings.showClientDownloads"
                    class="text-dimmed mt-3.5 text-[12.5px] leading-5"
                  >
                    <span>{{
                      t('connectHub.magpie.browserPromptPrefix')
                    }}</span>
                    {{ ' ' }}
                    <a
                      :href="MAGPIE_DOWNLOAD_URL"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-toned decoration-default hover:text-highlighted font-medium underline underline-offset-4 transition-colors"
                    >
                      {{ t('connectHub.magpie.downloadLink') }}
                    </a>
                  </p>
                  <div
                    v-if="
                      fallbackNotice?.tool === 'magpie' &&
                      fallbackNotice.deeplink
                    "
                    data-testid="connect-agent-magpie-fallback"
                    class="border-primary/25 bg-primary/8 text-default mt-4 space-y-2.5 rounded-xl border p-3.5 text-xs"
                  >
                    <p class="text-toned leading-5">
                      {{ t('connectHub.magpie.fallbackHint') }}
                    </p>
                    <div class="flex flex-wrap items-center gap-2">
                      <a
                        :href="fallbackNotice.deeplink"
                        class="border-default bg-default text-highlighted hover:bg-elevated inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors"
                        @click="
                          onExternalDeeplinkClick(
                            'magpie',
                            fallbackNotice.deeplink,
                            fallbackNotice.webUrl
                          )
                        "
                      >
                        <Icon
                          name="refresh"
                          size="xs"
                          class="size-3"
                          aria-hidden="true"
                        />
                        <span>{{ t('connectHub.magpie.retryOpen') }}</span>
                      </a>
                      <button
                        type="button"
                        color="neutral"
                        variant="soft"
                        size="xs"
                        :icon="
                          copiedId === 'magpie-deeplink'
                            ? 'i-lucide-check'
                            : 'i-lucide-copy'
                        "
                        @click="
                          copyText('magpie-deeplink', fallbackNotice.deeplink)
                        "
                      >
                        {{
                          copiedId === 'magpie-deeplink'
                            ? t('connectHub.magpie.deeplinkCopied')
                            : t('connectHub.magpie.copyDeeplink')
                        }}
                      </button>
                      <a
                        v-if="fallbackNotice.webUrl"
                        :href="fallbackNotice.webUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="border-default bg-default text-toned hover:bg-elevated hover:text-highlighted inline-flex min-h-8 items-center gap-1 rounded-lg border px-3 text-xs font-medium transition-colors"
                      >
                        <span>{{ t('connectHub.magpie.openWebImport') }}</span>
                        <Icon
                          name="externalLink"
                          size="xs"
                          class="size-3"
                          aria-hidden="true"
                        />
                      </a>
                    </div>
                  </div>
                </template>
              </div>

              <!-- Manual Config Block with inline key status & one-click Create Key -->
              <div class="space-y-3 pt-1">
                <div>
                  <h3 class="text-highlighted text-[14.5px] font-semibold">
                    {{ t('connectHub.agent.orManualConfig') }}
                  </h3>
                  <p class="text-muted mt-1 text-[13.5px] leading-6">
                    {{ activeManualDescription }}
                  </p>
                </div>

                <div class="space-y-1.5">
                  <label
                    for="manual-agent-model"
                    class="block text-sm font-medium"
                    >{{ t('keys.ccsImport.model') }}</label
                  >
                  <select
                    v-if="!failed"
                    id="manual-agent-model"
                    v-model="manualModel"
                    :disabled="!hasLiveKey || modelsLoading || !models.length"
                    class="border-default bg-default w-full max-w-md rounded-lg border px-3 py-2 text-sm"
                  >
                    <option value="">
                      {{
                        t(
                          modelsLoading
                            ? 'keys.ccsImport.modelLoading'
                            : 'keys.ccsImport.modelPlaceholder'
                        )
                      }}
                    </option>
                    <option v-for="id in models" :key="id" :value="id">
                      {{ id }}
                    </option>
                  </select>
                  <input
                    v-else
                    id="manual-agent-model"
                    v-model.trim="manualModel"
                    placeholder="MODEL_ID"
                    class="border-default bg-default w-full max-w-md rounded-lg border px-3 py-2 text-sm"
                  />
                  <div
                    v-if="hasLiveKey && !modelsLoading && !models.length"
                    class="text-muted flex flex-wrap items-center gap-2 text-xs"
                  >
                    <span role="status">{{
                      t(
                        failed
                          ? 'keys.ccsImport.modelLoadFailed'
                          : 'keys.ccsImport.modelEmpty'
                      )
                    }}</span>
                    <button
                      type="button"
                      class="text-primary"
                      @click="reload++"
                    >
                      {{ t('keys.ccsImport.modelRetry') }}
                    </button>
                  </div>
                </div>

                <div
                  data-testid="connect-manual-card"
                  class="border-default/80 bg-muted/35 overflow-hidden rounded-2xl border"
                >
                  <div
                    class="border-default/80 bg-muted/55 flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2"
                  >
                    <div
                      class="scrollbar-hide flex min-w-0 items-center gap-1 overflow-x-auto"
                      role="tablist"
                    >
                      <button
                        v-for="tab in activeManualTabs"
                        :key="tab.id"
                        type="button"
                        role="tab"
                        :data-testid="`connect-manual-tab-${tab.id}`"
                        :aria-selected="activeManualTab.id === tab.id"
                        class="shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors"
                        :class="
                          activeManualTab.id === tab.id
                            ? 'bg-default text-highlighted ring-default ring-1 ring-inset'
                            : 'text-muted hover:text-highlighted'
                        "
                        @click="activeManualTabId = tab.id"
                      >
                        {{ tab.label }}
                      </button>
                    </div>

                    <div class="flex flex-wrap items-center gap-2">
                      <template v-if="hasLiveKey">
                        <span
                          class="text-success inline-flex items-center gap-1.5 text-xs font-medium"
                        >
                          <span
                            class="bg-success h-1.5 w-1.5 rounded-full"
                            aria-hidden="true"
                          />
                          <span>{{
                            activeKeyName ||
                            t('connectHub.agent.keyStatusReady')
                          }}</span>
                        </span>
                        <button
                          type="button"
                          color="neutral"
                          variant="ghost"
                          size="xs"
                          :icon="maskKey ? 'i-lucide-eye' : 'i-lucide-eye-off'"
                          @click="
                            isProfileTab
                              ? copyText('profile-key', liveApiKey)
                              : (maskKey = !maskKey)
                          "
                        >
                          <template v-if="isProfileTab"
                            >{{
                              t(
                                copiedId === 'profile-key'
                                  ? 'common.copied'
                                  : 'common.copy'
                              )
                            }}
                            API Key</template
                          >
                          <template v-else>{{
                            maskKey
                              ? t('connectHub.agent.showPlainKey')
                              : t('connectHub.agent.hidePlainKey')
                          }}</template>
                        </button>
                        <button
                          type="button"
                          color="neutral"
                          variant="soft"
                          size="xs"
                          :icon="
                            copiedId === 'manual-snippet'
                              ? 'i-lucide-check'
                              : 'i-lucide-copy'
                          "
                          data-testid="connect-copy-manual"
                          @click="
                            copyText('manual-snippet', activeManualRawCode)
                          "
                        >
                          {{
                            copiedId === 'manual-snippet'
                              ? t('common.copied')
                              : t('common.copy')
                          }}
                        </button>
                      </template>
                      <template v-else>
                        <span
                          class="text-dimmed text-xs"
                          data-testid="connect-manual-key-status"
                        >
                          {{
                            userKeys.length > 0
                              ? t('connectHub.agent.keyStatusLocked')
                              : t('connectHub.agent.keyStatusUncreated')
                          }}
                        </span>
                        <button
                          type="button"
                          v-if="hasSealedSelectableKey"
                          color="neutral"
                          variant="ghost"
                          size="xs"
                          class="rounded-xl"
                          data-testid="connect-manual-unlock-key"
                          @click="openUnlockDialog"
                        >
                          {{ t('connectHub.agent.unlockKeyBtn') }}
                        </button>
                        <button
                          type="button"
                          color="neutral"
                          variant="outline"
                          size="xs"
                          class="rounded-xl px-3 font-medium"
                          data-testid="connect-manual-create-key"
                          @click="openCreateModal"
                        >
                          {{ t('connectHub.agent.createKeyBtn') }}
                        </button>
                      </template>
                    </div>
                  </div>
                  <pre
                    data-testid="connect-manual-code"
                    class="text-highlighted max-w-full overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-6"
                  ><code>{{ activeManualDisplayCode }}</code></pre>
                </div>

                <ul
                  v-if="activeManualNotes.length"
                  class="text-muted list-disc space-y-1.5 pl-4 text-[13px] leading-6"
                >
                  <li
                    v-for="note in activeManualNotes"
                    :key="note"
                    class="wrap-anywhere"
                  >
                    {{ note }}
                  </li>
                </ul>
              </div>
            </div>
          </li>

          <!-- Step 3: Launch -->
          <li
            class="grid grid-cols-1 gap-3 sm:grid-cols-[2rem_minmax(0,1fr)] sm:gap-4"
          >
            <span
              class="border-default bg-elevated text-toned flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold tabular-nums"
              aria-hidden="true"
            >
              3
            </span>
            <div class="min-w-0 space-y-3">
              <div>
                <h2 class="text-highlighted text-[16px] font-semibold">
                  {{ activeLaunchTitle }}
                </h2>
                <p class="text-muted mt-1 text-[13.5px] leading-6">
                  {{ activeLaunchDescription }}
                </p>
              </div>

              <div
                class="border-default bg-default overflow-hidden rounded-2xl border shadow-(--app-shadow-card)"
              >
                <div
                  class="border-default bg-muted/50 flex items-center justify-between gap-2 border-b px-4 py-2"
                >
                  <span class="text-muted font-mono text-xs">{{
                    activeLaunchLabel
                  }}</span>
                  <button
                    type="button"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    :icon="
                      copiedId === 'launch-cmd'
                        ? 'i-lucide-check'
                        : 'i-lucide-copy'
                    "
                    data-testid="connect-copy-launch"
                    @click="copyText('launch-cmd', activeLaunchCommand)"
                  >
                    {{
                      copiedId === 'launch-cmd'
                        ? t('common.copied')
                        : t('common.copy')
                    }}
                  </button>
                </div>
                <pre
                  class="text-highlighted max-w-full overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-6"
                ><code>{{ activeLaunchCommand }}</code></pre>
              </div>

              <p class="text-muted text-[13px] leading-6">
                <span>{{ t('connectHub.agent.requestsLogHint') }}</span>
                {{ ' ' }}
                <router-link
                  to="/usage"
                  data-testid="connect-view-usage"
                  class="text-highlighted decoration-default hover:text-primary font-medium underline underline-offset-4 transition-colors"
                >
                  {{ t('connectHub.viewUsageLogs') }}
                </router-link>
              </p>
            </div>
          </li>
        </ol>
      </template>

      <!-- Fallback for unknown agent id -->
      <template v-else>
        <div class="space-y-4">
          <h1 class="text-highlighted text-[24px] font-semibold">
            {{ t('connectHub.agent.unknownAgentTitle') }}
          </h1>
          <p class="text-muted text-[14px] leading-6">
            {{ t('connectHub.agent.unknownAgentDesc') }}
          </p>
          <ConnectAgentGrid :items="agentCards" preferred-tool="magpie" />
        </div>
      </template>

      <!-- Shared quiet footer strip linking to full docs / mobile setup -->
      <footer
        class="border-default text-muted flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-[13px]"
      >
        <span>{{ t('connectHub.moreAgentsDocsHint') }}</span>
        <router-link
          to="/docs?page=agent-setup"
          data-testid="connect-open-full-docs"
          class="text-highlighted hover:text-primary inline-flex items-center gap-1.5 font-medium transition-colors"
        >
          <span>{{ t('connectHub.openFullDocs') }}</span>
          <Icon
            name="arrowRight"
            size="xs"
            class="size-3.5"
            aria-hidden="true"
          />
        </router-link>
      </footer>
    </div>

    <CcsImport
      v-if="showCcsImportModal && liveApiKey"
      :secret="liveApiKey"
      :site-name="siteName"
      :initial-app="activeCcSwitchApp"
      :allowed-apps="activeAgent ? [activeCcSwitchApp] : undefined"
      :models="models"
      :loading="modelsLoading"
      :failed="failed"
      @reload="reload++"
      @close="showCcsImportModal = false"
    />
  </main>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import ConnectAgentGrid from '@/components/connect/ConnectAgentGrid.vue'
import Icon from '@/components/icons/Icon.vue'
import {
  getConnectHubAgents,
  getConnectHubCardItems,
  type ConnectToolId,
} from '@/data/connectHubGuides'
import {
  buildCcSwitchImportDeeplink,
  fetchCcSwitchModels,
  pickCcSwitchModel,
  defaultCcSwitchModel,
  type CcSwitchApp,
} from '@/utils/ccswitchImport'
import {
  buildMagpieAppDeeplink,
  buildMagpieWebFallbackUrl,
  MAGPIE_DOWNLOAD_URL,
} from '@/utils/magpieImport'

import downloads from '../../src/lib/client-downloads.json'
import { settings, useClipboard } from './adapter.js'
import CcsImport from './CcsImport.vue'
import { codexProfileCommand, codexProfileName } from './codex-profile'
import { guideIcon } from './guide-icon.js'
import { manualModelCode, shellArgument } from './manual-model'
import { siteUsageScript } from './site-usage.js'
import TokenPicker from './TokenPicker.vue'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const { copyToClipboard } = useClipboard()
const frame = window.frameElement as HTMLIFrameElement
const noBalance = computed(() => settings.balanceEmpty)
const isSubsite = ref(false)
const hideCcsImport = ref(false)
const siteName = computed(() => settings.siteName)
const siteLogo = computed(() => settings.siteLogo)
const endpointOrigin = computed(() => location.origin)
const LAUNCH_FALLBACK_DELAY_MS = 1300
const ccSwitchDownloadUrl = downloads.ccSwitch
const viewMode = computed(() =>
  ['magpie', 'cc-switch'].includes(String(route.params.agent))
    ? route.params.agent
    : 'agent'
)
const routeAgentParam = computed(() => String(route.params.agent || ''))
const userKeys = ref([])
const selectedKeyId = ref(null)
const liveApiKey = ref('')
const activeKeyName = ref('')
const maskKey = ref(true)

const hasLiveKey = computed(() => liveApiKey.value.trim().length > 0)
const maskedDisplayKey = computed(() => {
  const raw = liveApiKey.value.trim()
  if (!raw) return 'sk-••••••••••••'
  if (!maskKey.value) return raw
  if (raw.length <= 12) return '••••••••••••'
  return `${raw.slice(0, 7)}••••••••${raw.slice(-4)}`
})

const selectedUserKey = computed(() => {
  if (selectedKeyId.value == null) return userKeys.value[0] ?? null
  return userKeys.value.find((k) => k.id === selectedKeyId.value) ?? null
})

const isSelectedKeyUnlocked = computed(() => Boolean(liveApiKey.value))
const hasSealedSelectableKey = computed(() =>
  Boolean(selectedUserKey.value && !liveApiKey.value)
)
// Catalog & active agent
const catalogOptionsRaw = computed(() => ({
  siteName: siteName.value,
  origin: endpointOrigin.value,
  apiKey: hasLiveKey.value ? liveApiKey.value.trim() : undefined,
  isSubsite: isSubsite.value,
}))
const catalogOptionsDisplay = computed(() => ({
  siteName: siteName.value,
  origin: endpointOrigin.value,
  apiKey: hasLiveKey.value ? maskedDisplayKey.value : undefined,
  isSubsite: isSubsite.value,
}))

const agentsRaw = computed(() =>
  getConnectHubAgents(locale.value, catalogOptionsRaw.value)
)
const agentsDisplay = computed(() =>
  getConnectHubAgents(locale.value, catalogOptionsDisplay.value)
)
const agentCards = computed(() =>
  getConnectHubCardItems(locale.value, catalogOptionsDisplay.value)
)

const activeAgent = computed(() => {
  const id = routeAgentParam.value
  if (id === 'claude-desktop') {
    return agentsDisplay.value.find((a) => a.id === 'claude-code') ?? null
  }
  return agentsDisplay.value.find((a) => a.id === id) ?? null
})
const activeAgentRaw = computed(() => {
  const id = routeAgentParam.value
  if (id === 'claude-desktop') {
    return agentsRaw.value.find((a) => a.id === 'claude-code') ?? null
  }
  return agentsRaw.value.find((a) => a.id === id) ?? null
})

const activeAgentId = computed(() => activeAgent.value?.id ?? '')

// Variant / tool / tab state
const activeVariantId = ref('')
const activeTool = ref<ConnectToolId>(
  hideCcsImport.value ? 'magpie' : 'cc-switch'
)
const activeInstallTabId = ref('')
const activeManualTabId = ref('')

const activeVariant = computed(() => {
  const variants = activeAgent.value?.variants
  if (!variants?.length) return null
  return variants.find((v) => v.id === activeVariantId.value) ?? variants[0]
})
const activeVariantRaw = computed(() => {
  const variants = activeAgentRaw.value?.variants
  if (!variants?.length) return null
  return variants.find((v) => v.id === activeVariantId.value) ?? variants[0]
})

const activeVariantLabel = computed(
  () =>
    activeVariant.value?.label ||
    activeAgent.value?.cardName ||
    activeAgent.value?.name ||
    ''
)
const activeCcSwitchApp = computed<CcSwitchApp>(
  () =>
    activeVariant.value?.ccSwitchApp ??
    activeAgent.value?.ccSwitchApp ??
    'claude'
)
const activeRequiresModelInCcs = computed(() =>
  Boolean(
    activeVariant.value?.requiresModelInCcs ??
    activeAgent.value?.requiresModelInCcs
  )
)
const activeInstallTabs = computed(
  () => activeVariant.value?.installTabs ?? activeAgent.value?.installTabs ?? []
)
const activeInstallTab = computed(
  () =>
    activeInstallTabs.value.find((t) => t.id === activeInstallTabId.value) ??
    activeInstallTabs.value[0] ?? { id: '', label: '', command: '' }
)
const activeInstallHint = computed(
  () => activeVariant.value?.installHint ?? activeAgent.value?.installHint ?? ''
)
const activeManualDescription = computed(() =>
  isProfileTab.value
    ? `${activeManualTab.value.label} → ~/.codex/${profileName.value}.config.toml`
    : (activeVariant.value?.manualDescription ??
      activeAgent.value?.manualDescription ??
      '')
)
const profileName = computed(() => codexProfileName(endpointOrigin.value))
const activeManualTabs = computed(() => {
  const tabs =
    activeVariant.value?.manualTabs ?? activeAgent.value?.manualTabs ?? []
  if (activeAgentId.value !== 'codex') return tabs
  return [
    { id: 'write-powershell', label: 'PowerShell', code: '' },
    { id: 'write-bash', label: 'Bash', code: '' },
    ...tabs,
  ]
})
const activeManualTabsRaw = computed(
  () =>
    activeVariantRaw.value?.manualTabs ?? activeAgentRaw.value?.manualTabs ?? []
)
const activeManualTab = computed(
  () =>
    activeManualTabs.value.find((t) => t.id === activeManualTabId.value) ??
    activeManualTabs.value[0] ?? { id: '', label: '', code: '' }
)
const manualModel = ref('')
const isProfileTab = computed(() =>
  activeManualTab.value.id.startsWith('write-')
)
const manualAgent = computed(
  () => activeVariant.value?.id ?? activeAgentId.value
)
watch(manualAgent, () => {
  manualModel.value = ''
})
function manualCode(tab: { id: string; code: string }) {
  if (isProfileTab.value) {
    const config = activeManualTabsRaw.value.find(
      (item) => item.id === 'config-toml'
    )
    const defaultModel =
      config?.code.match(/^model = "([^"]+)"$/m)?.[1] ?? 'MODEL_ID'
    return codexProfileCommand(
      tab.id,
      endpointOrigin.value,
      manualModel.value || defaultModel
    )
  }
  return manualModelCode(manualAgent.value, tab, manualModel.value)
}
const installCommand = computed(() => {
  const tab = activeInstallTab.value
  if (tab.id !== 'magpie' || !manualModel.value) return tab.command
  return tab.command.replace(/(\S+\/)[^\s/]+$/, (_, provider) =>
    shellArgument(provider + manualModel.value)
  )
})
const activeManualDisplayCode = computed(() =>
  manualCode(activeManualTab.value)
)
const activeManualRawCode = computed(() => {
  const match = activeManualTabsRaw.value.find(
    (t) => t.id === activeManualTab.value.id
  )
  return manualCode(match ?? activeManualTab.value)
})
const activeManualNotes = computed(
  () => activeVariant.value?.manualNotes ?? activeAgent.value?.manualNotes ?? []
)
const activeLaunchTitle = computed(
  () => activeVariant.value?.launchTitle ?? activeAgent.value?.launchTitle ?? ''
)
const activeLaunchDescription = computed(() =>
  isProfileTab.value
    ? ''
    : (activeVariant.value?.launchDescription ??
      activeAgent.value?.launchDescription ??
      '')
)
const activeLaunchLabel = computed(
  () => activeVariant.value?.launchLabel ?? activeAgent.value?.launchLabel ?? ''
)
const activeLaunchCommand = computed(() =>
  isProfileTab.value
    ? `codex -p ${profileName.value}`
    : (activeVariant.value?.launchCommand ??
      activeAgent.value?.launchCommand ??
      '')
)

// Official Magpie & CC Switch Deeplinks
const magpieAppDeeplink = computed(() =>
  buildMagpieAppDeeplink({
    baseUrl: endpointOrigin.value,
    providerName: siteName.value,
    apiKey: liveApiKey.value.trim() || undefined,
    iconUrl: siteLogo.value,
    isSubsite: isSubsite.value,
  })
)
const magpieAppDeeplinkNoKey = computed(() =>
  buildMagpieAppDeeplink({
    baseUrl: endpointOrigin.value,
    providerName: siteName.value,
    iconUrl: siteLogo.value,
    isSubsite: isSubsite.value,
  })
)
const magpieWebFallbackUrl = computed(() =>
  buildMagpieWebFallbackUrl({
    baseUrl: endpointOrigin.value,
    providerName: siteName.value,
    apiKey: liveApiKey.value.trim() || undefined,
    iconUrl: siteLogo.value,
    isSubsite: isSubsite.value,
  })
)
const magpieWebFallbackUrlNoKey = computed(() =>
  buildMagpieWebFallbackUrl({
    baseUrl: endpointOrigin.value,
    providerName: siteName.value,
    iconUrl: siteLogo.value,
    isSubsite: isSubsite.value,
  })
)

const models = ref<string[]>([])
const modelsLoading = ref(false)
const failed = ref(false)
const reload = ref(0)
watch([liveApiKey, reload], async ([secret], _, cleanup) => {
  const abort = new AbortController()
  cleanup(() => abort.abort())
  models.value = []
  manualModel.value = ''
  failed.value = false
  modelsLoading.value = !!secret
  if (!secret) return
  try {
    const ids = await fetchCcSwitchModels(location.origin, secret, abort.signal)
    if (!abort.signal.aborted) models.value = ids
  } catch {
    if (!abort.signal.aborted) failed.value = true
  } finally {
    if (!abort.signal.aborted) modelsLoading.value = false
  }
})
const directCcSwitchDeeplink = computed(
  () =>
    liveApiKey.value &&
    buildCcSwitchImportDeeplink({
      baseUrl: location.origin,
      providerName: siteName.value,
      apiKey: liveApiKey.value,
      app: activeCcSwitchApp.value,
      model: models.value.length
        ? pickCcSwitchModel(
            defaultCcSwitchModel(activeCcSwitchApp.value),
            models.value,
            activeCcSwitchApp.value
          )
        : '',
      usageScript: siteUsageScript,
    })
)
// Calm fallback detection (blur/visibilitychange, never red toast or 100ms timer)
const fallbackNotice = ref<{
  tool: ConnectToolId
  deeplink: string
  webUrl?: string
} | null>(null)
let fallbackTimer: ReturnType<typeof setTimeout> | null = null
let fallbackCleanup: (() => void) | null = null
let fallbackWatchGen = 0

function clearFallbackWatch() {
  fallbackWatchGen += 1
  if (fallbackTimer) {
    clearTimeout(fallbackTimer)
    fallbackTimer = null
  }
  if (fallbackCleanup) {
    fallbackCleanup()
    fallbackCleanup = null
  }
}

function onExternalDeeplinkClick(
  tool: ConnectToolId,
  deeplink: string,
  webUrl?: string
) {
  clearFallbackWatch()
  if (!deeplink || typeof window === 'undefined') return
  const watchGen = fallbackWatchGen
  const expectedKey = liveApiKey.value.trim()
  const expectedPath = route.fullPath
  const expectedEndpoint = endpointOrigin.value
  let left = false
  const markLeft = () => {
    left = true
    clearFallbackWatch()
  }
  const onVis = () => {
    if (document.hidden) markLeft()
  }
  window.addEventListener('blur', markLeft, { once: true })
  document.addEventListener('visibilitychange', onVis)
  fallbackCleanup = () => {
    window.removeEventListener('blur', markLeft)
    document.removeEventListener('visibilitychange', onVis)
  }
  fallbackTimer = setTimeout(() => {
    const stillValid =
      !left &&
      !disposed &&
      watchGen === fallbackWatchGen &&
      liveApiKey.value.trim() === expectedKey &&
      route.fullPath === expectedPath &&
      endpointOrigin.value === expectedEndpoint
    clearFallbackWatch()
    if (stillValid) {
      fallbackNotice.value = { tool, deeplink, webUrl }
    }
  }, LAUNCH_FALLBACK_DELAY_MS)
}

// Clipboard helper
const copiedId = ref('')
let copiedTimer: ReturnType<typeof setTimeout> | null = null

async function copyText(id: string, value: string) {
  if (!value) return
  const ok = await copyToClipboard(value, t('common.copied'))
  if (!ok) return
  copiedId.value = id
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copiedId.value = ''
    copiedTimer = null
  }, 2000)
}

function selectVariant(id: string) {
  activeVariantId.value = id
  const nextQuery = {
    ...route.query,
    variant: id === activeAgent.value?.id ? undefined : id,
  }
  if (routeAgentParam.value === 'claude-desktop' && activeAgent.value?.id) {
    void router.replace({
      path: `/connect/${activeAgent.value.id}`,
      query: nextQuery,
    })
    return
  }
  void router.replace({
    query: nextQuery,
  })
}

const showCcsImportModal = ref(false)
let disposed = false
let pendingTool = ''
function onSelectKeyPicked(id) {
  selectedKeyId.value = id
  liveApiKey.value = activeKeyName.value = ''
  maskKey.value = true
  pendingTool = ''
  fallbackNotice.value = null
  clearFallbackWatch()
}
function openCreateModal(tool = '') {
  pendingTool = typeof tool === 'string' ? tool : ''
  frame.dispatchEvent(new CustomEvent('docs-create-token'))
}
function openUnlockDialog() {
  const option = selectedUserKey.value
  if (!option) return
  frame.dispatchEvent(
    new CustomEvent('docs-reveal-token', {
      detail: {
        option,
        done(secret) {
          if (disposed || option.id !== selectedKeyId.value) return
          if (secret) {
            liveApiKey.value = secret
            activeKeyName.value = option.name
            showCcsImportModal.value = pendingTool === 'cc-switch'
          }
          pendingTool = ''
        },
      },
    })
  )
}
function startCreateOrUnlock(tool) {
  pendingTool = tool
  if (selectedUserKey.value) openUnlockDialog()
  else openCreateModal(tool)
}
function openCcsImportModal() {
  if (liveApiKey.value) showCcsImportModal.value = true
  else startCreateOrUnlock('cc-switch')
}
function loadKeys() {
  frame.dispatchEvent(
    new CustomEvent('docs-list-tokens', {
      detail: {
        page: 1,
        done(items) {
          if (disposed) return
          userKeys.value = items
          if (!selectedKeyId.value) selectedKeyId.value = items[0]?.id
        },
      },
    })
  )
}
function created(event) {
  liveApiKey.value = event.detail.key
  activeKeyName.value = event.detail.name || ''
  selectedKeyId.value = event.detail.id
  showCcsImportModal.value =
    event.detail.importToCcs || pendingTool === 'cc-switch'
  pendingTool = ''
  loadKeys()
}
// Sync route query (?tool=magpie|cc-switch, ?variant=claude-desktop) & tab defaults
watch(
  [
    () => route.path,
    () => route.query.tool,
    () => route.query.variant,
    activeAgentId,
  ],
  () => {
    fallbackNotice.value = null
    clearFallbackWatch()

    const qTool =
      typeof route.query.tool === 'string'
        ? route.query.tool.trim().toLowerCase()
        : ''
    if (qTool === 'magpie') {
      activeTool.value = 'magpie'
    } else if (qTool === 'cc-switch') {
      activeTool.value = hideCcsImport.value ? 'magpie' : 'cc-switch'
    } else if (hideCcsImport.value) {
      activeTool.value = 'magpie'
    }

    const qVariant =
      typeof route.query.variant === 'string'
        ? route.query.variant.trim().toLowerCase()
        : ''
    if (activeAgent.value?.variants?.some((v) => v.id === qVariant)) {
      activeVariantId.value = qVariant
    } else if (routeAgentParam.value === 'claude-desktop') {
      activeVariantId.value = 'claude-desktop'
    } else if (activeAgent.value?.variants?.length) {
      activeVariantId.value = activeAgent.value.variants[0].id
    } else {
      activeVariantId.value = ''
    }

    activeInstallTabId.value = activeInstallTabs.value[0]?.id ?? ''
    activeManualTabId.value = activeManualTabs.value[0]?.id ?? ''
  },
  { immediate: true }
)

watch(activeVariantId, () => {
  activeInstallTabId.value = activeInstallTabs.value[0]?.id ?? ''
  activeManualTabId.value = activeManualTabs.value[0]?.id ?? ''
})
onMounted(() => {
  loadKeys()
  frame.addEventListener('docs-token-created', created)
})
onBeforeUnmount(() => {
  disposed = true
  frame.removeEventListener('docs-token-created', created)
  clearFallbackWatch()
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>
<style>
.connect-page {
  padding: clamp(1rem, 3vw, 2.5rem);
  color: var(--ui-text);
  background: var(--ui-bg);
  min-height: 100dvh;
}
.connect-page button[variant] {
  padding: 0.45rem 0.85rem;
  border-radius: 0.4rem;
  font-size: 0.825rem;
  cursor: pointer;
}
.connect-page button[variant='outline'] {
  border: 1px solid var(--ui-border);
}
.connect-page button[variant='solid'] {
  background: var(--ui-text-highlighted);
  color: var(--ui-bg);
}
</style>
