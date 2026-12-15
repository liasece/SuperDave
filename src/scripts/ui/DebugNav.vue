<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
const DEBUG_NAV_ENTRIES = [
  { id: 'title', name: '标题', ico: '🏠' },
  { id: 'hub', name: '据点', ico: '🏪' },
  { id: 'dive', name: '潜水', ico: '🤿' },
  { id: 'boss', name: 'Boss', ico: '🦀' },
  { id: 'restaurant', name: '餐厅', ico: '🍣' },
  { id: 'farm', name: '养鱼场', ico: '🐟' },
  { id: 'kelp', name: '海藻场', ico: '🌿' },
  { id: 'landfarm', name: '陆地农场', ico: '🌾' },
  { id: 'village', name: '鲛人村', ico: '🏘️' },
  { id: 'minigame', name: '迷你游戏', ico: '🎮' },
  { id: 'shop', name: '商店', ico: '🛒' },
  { id: 'codex', name: '图鉴', ico: '📖' },
  { id: 'weapons', name: '武器', ico: '🔫' },
  { id: 'amulets', name: '护符', ico: '📿' },
  { id: 'materials', name: '材料', ico: '💎' },
  { id: 'quests', name: '任务', ico: '📜' },
  { id: 'camera', name: '相机', ico: '📷' },
  { id: 'drone', name: '无人机', ico: '🛸' },
  { id: 'photos', name: '照片册', ico: '🖼️' },
  { id: 'sleep', name: '睡觉', ico: '😴' },
] as const;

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
