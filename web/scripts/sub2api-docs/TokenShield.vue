<script setup>
defineProps({ item: Object })
</script>
<template>
  <svg
    class="docs-token-shield"
    :data-protection="item.protection"
    role="img"
    :aria-label="item.label"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <title>{{ item.label }}</title>
    <path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3z" />
    <path v-if="item.protection === 'red'" d="M12 8v4m0 4h.01" />
    <path v-else d="m9 12 2 2 4-4" />
  </svg>
</template>
<style>
.docs-token-shield {
  width: 1rem;
  height: 1rem;
  flex: none;
}
.docs-token-shield[data-protection='green'] {
  color: #059669;
}
.docs-token-shield[data-protection='amber'] {
  color: #b45309;
}
.docs-token-shield[data-protection='red'] {
  color: #dc2626;
}
.dark .docs-token-shield[data-protection='green'] {
  color: #34d399;
}
.dark .docs-token-shield[data-protection='amber'] {
  color: #fbbf24;
}
.dark .docs-token-shield[data-protection='red'] {
  color: #f87171;
}
</style>
