<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import { DEBUG_NAV_ENTRIES } from './ui-facade';

const props = defineProps<{
  onGo(id: string, name: string): void;
}>();

const current = computed(() => uiProjection.debugNav.current);
const open = computed(() => uiProjection.debugNav.open);

function isCurrent(id: string): boolean {
  if (!id || !current.value) return false;
  return id === current.value ||
    (id === 'restaurant' && current.value === 'night') ||
    (id === 'title' && current.value === 'boot');
}
</script>

<template>
  <div :class="['debug-nav', { 'is-open': open }]">
    <button
      v-for="entry in DEBUG_NAV_ENTRIES"
      :key="entry.id"
      type="button"
      class="debug-nav-btn"
      :class="{ 'is-current': isCurrent(entry.id) }"
      :data-jump-to="entry.id"
      :title="entry.name"
      @click="props.onGo(entry.id, entry.name)"
    >
      <span class="debug-nav-ico">{{ entry.ico }}</span>
      <span class="debug-nav-label">{{ entry.name }}</span>
    </button>
  </div>
</template>
