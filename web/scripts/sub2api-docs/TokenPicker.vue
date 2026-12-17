<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, useId } from 'vue'

import Icon from '@/components/icons/Icon.vue'

import TokenShield from './TokenShield.vue'

const props = defineProps({ options: Array, label: String, disabled: Boolean })
const selected = defineModel()
const current = computed(() =>
  props.options.find((option) => option.id === selected.value)
)
const root = ref(null)
const trigger = ref(null)
const open = ref(false)
const listId = useId()
function toggle() {
  open.value = !open.value
  if (open.value)
    nextTick(() => root.value?.querySelector('[aria-selected="true"]')?.focus())
}
function close() {
  open.value = false
  trigger.value?.focus()
}
function move(event, index) {
  const last = props.options.length - 1
  const position = {
    ArrowDown: Math.min(index + 1, last),
    ArrowUp: Math.max(index - 1, 0),
    Home: 0,
    End: last,
  }[event.key]
  if (position === undefined) return
  event.preventDefault()
  root.value.querySelectorAll('[role="option"]')[position]?.focus()
}
function outside(event) {
  if (!root.value?.contains(event.target)) open.value = false
}
onMounted(() => document.addEventListener('pointerdown', outside))
onUnmounted(() => document.removeEventListener('pointerdown', outside))
</script>
<template>
  <div
    ref="root"
    class="docs-token-picker"
    @focusout="
      (event) => {
        if (event.relatedTarget && !root.contains(event.relatedTarget))
          open = false
      }
    "
    @keydown.esc.stop="close"
  >
    <button
      ref="trigger"
      type="button"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-label="
        current
          ? [label, current.name, current.groupLabel, current.label].join(' · ')
          : label
      "
      :disabled="disabled || !options.length"
      @click="toggle"
      @keydown.down.prevent="open || toggle()"
    >
      <span class="docs-token-caption">{{
        current ? current.name || '#' + current.id : label
      }}</span>
      <code v-if="current?.mask" class="docs-token-mask">{{
        current.mask
      }}</code>
      <span
        v-if="current"
        class="docs-token-group"
        :title="current.groupLabel"
        >{{ current.groupLabel }}</span
      >
      <span v-if="current" class="docs-token-badge"
        ><TokenShield :item="current" />{{ current.label }}</span
      >
      <Icon name="chevronDown" size="xs" />
    </button>
    <div
      v-if="open"
      :id="listId"
      role="listbox"
      :aria-label="label"
      class="docs-token-menu"
    >
      <button
        v-for="(item, index) in options"
        :key="item.id"
        type="button"
        role="option"
        tabindex="-1"
        :aria-selected="item.id === selected"
        @keydown="move($event, index)"
        @click="
          selected = item.id
          close()
        "
      >
        <span class="docs-token-caption"
          ><strong>{{ item.name || '#' + item.id }}</strong
          ><small>#{{ item.id }} · {{ item.mask }}</small></span
        >
        <span class="docs-token-group" :title="item.groupLabel">{{
          item.groupLabel
        }}</span>
        <TokenShield :item="item" />
      </button>
    </div>
  </div>
</template>
<style>
.docs-token-group {
  max-width: 38%;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0.1rem 0.4rem;
  border-radius: 0.25rem;
  background: var(--ui-bg-elevated);
  color: var(--ui-text-muted);
  font-size: 0.75rem;
}
.docs-token-picker {
  position: relative;
  flex: 1 1 15rem;
  min-width: 0;
  max-width: 100%;
  font-size: 0.875rem;
}
.docs-token-picker > button {
  min-height: 2.5rem;
}
.docs-token-picker > button .docs-token-caption {
  flex: 0 1 auto;
}
.docs-token-picker > button > svg:last-child {
  margin-inline-start: auto;
  flex: none;
}
.docs-token-mask {
  font-size: 0.75rem;
  color: var(--ui-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
}
.docs-token-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex: none;
  font-size: 0.72rem;
}
@media (max-width: 640px) {
  .docs-token-picker {
    flex-basis: 100%;
  }
}
.docs-token-picker button {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 0.6rem;
  text-align: start;
  padding: 0.5rem 0.75rem;
}
.docs-token-picker > button,
.docs-token-menu {
  border: 1px solid var(--ui-border);
  background: var(--ui-bg);
  border-radius: 0.4rem;
}
.docs-token-caption {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.docs-token-caption strong,
.docs-token-caption small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
}
.docs-token-caption small {
  color: var(--ui-text-muted);
  font-family: monospace;
}
.docs-token-menu {
  position: absolute;
  top: calc(100% + 0.25rem);
  inset-inline: 0;
  z-index: 12;
  padding: 0.25rem;
  max-height: min(17rem, 40dvh);
  overflow: auto;
  box-shadow: 0 4px 12px rgb(0 0 0 / 10%);
}
.docs-token-menu button:hover,
.docs-token-menu button:focus-visible,
.docs-token-menu [aria-selected='true'] {
  background: var(--ui-bg-elevated);
}
</style>
