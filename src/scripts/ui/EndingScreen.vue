<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import { fmt, pickNum, yen } from './ui-format';

const props = defineProps<{ onRestart(): void }>();

const ending = computed(() => uiProjection.ending);
const win = computed(() => !!ending.value?.win);
const data = computed(() => ending.value?.data ?? {});
const stats = computed(() => {
  const raw = data.value as Record<string, unknown>;
  const nested = raw.stats && typeof raw.stats === 'object' && !Array.isArray(raw.stats)
    ? (raw.stats as Record<string, unknown>)
    : raw;
  return nested;
});
const reason = computed(() => {
  if (win.value) return '';
  const raw = data.value as Record<string, unknown>;
  return raw.reason != null ? String(raw.reason) : '';
});
const titleText = computed(() => stats.value.legs ? '月湾航季圆满结束！' : (win.value ? '债务还清！寿司店正式属于你了！' : '游戏结束'));

function stat(label: string, keys: string[], unit: string): { label: string; value: string } {
  const v = pickNum(stats.value, keys);
  if (v == null) return { label, value: '—' };
  return { label, value: unit === 'yen' ? yen(v) : fmt(v) + ' ' + unit };
}

const rows = computed(() => [
  ...(stats.value.legs ? [stat('完成航次',['legs'],'次'),stat('获得印章',['stamps'],'枚')] : []),
  stat('总捕获', ['totalCaught', 'caught', 'fishCaught'], '条'),
  stat('总营业额', ['totalRevenue', 'revenue'], 'yen'),
  stat('最佳一晚', ['bestNight', 'best'], 'yen'),
  stat('用时', ['days', 'day', 'dayCount'], '天'),
]);
</script>

<template>
  <div
    class="ending-screen"
    style="position:absolute;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;padding:24px;box-sizing:border-box;background:radial-gradient(ellipse at center, rgba(6,38,63,0.92) 0%, rgba(2,14,22,0.98) 100%);"
  >
    <div
      :class="['ending-title', win ? 'win' : 'lose']"
      :style="{ color: win ? '#ffd75e' : '#ff6b6b' }"
    >{{ titleText }}</div>
    <div v-if="win" class="ending-stats">
      <div v-for="row in rows" :key="row.label" style="font-size:15px;">{{ row.label }}：{{ row.value }}</div>
    </div>
    <div
      v-else-if="reason"
      style="font-size:15px;opacity:0.85;max-width:520px;line-height:1.6;"
    >{{ reason }}</div>
    <div style="display:flex;justify-content:center;">
      <button type="button" class="btn btn-primary" @click="props.onRestart">再开一局</button>
    </div>
  </div>
</template>
