<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';

const props = defineProps<{ deps: UiIconDeps }>();

const entries = computed(() => uiProjection.genericHudEntries);
const hint = computed(() => uiProjection.genericHudHint);
function hearts(entry: { hp: number; hpMax: number }): boolean[] {
  return Array.from({ length: Math.max(0, entry.hpMax || 0) }, (_, i) => i < entry.hp);
}
</script>

<template>
  <div
    v-if="uiProjection.genericHudVisible"
    class="hud"
    style="position:absolute;top:10px;left:10px;right:10px;z-index:30;"
  >
    <div
      v-for="entry in entries"
      :key="entry.key"
      :class="[
        'hud-item',
        { 'carry-full': entry.full },
        { 'o2-low': entry.kind === 'bar' && entry.critical },
      ]"
      :style="{ order: entries.indexOf(entry) }"
    >
      <UiIcon
        v-if="entry.icon"
        :deps="props.deps"
        :icon-key="entry.icon"
        :width="18"
        :height="18"
        :label="entry.text"
      />
      <template v-if="entry.kind === 'bar'">
        <span>{{ entry.text }}</span>
        <div class="hud-bar" style="width:120px;height:12px;">
          <div
            :class="['hud-bar-fill', { low: entry.low, critical: entry.critical }]"
            :style="{ width: `${Math.round(entry.fill * 1000) / 10}%` }"
          />
        </div>
      </template>
      <span
        v-else-if="entry.kind === 'hearts'"
        style="display:flex;gap:2px;align-items:center;"
      >
        <UiIcon
          v-for="(alive, i) in hearts(entry)"
          :key="i"
          :deps="props.deps"
          icon-key="ui:icon_heart"
          :width="16"
          :height="16"
          heart-fallback
          label="❤"
          :style="alive ? undefined : { opacity: '0.25', filter: 'grayscale(1)' }"
        />
      </span>
      <span v-else>{{ entry.text }}</span>
    </div>
  </div>

  <div
    v-if="uiProjection.genericHudVisible && hint"
    class="hud"
    style="position:absolute;top:auto;bottom:64px;left:0;right:0;z-index:30;justify-content:center;"
  >
    <div class="hud-item">{{ hint }}</div>
  </div>
</template>
