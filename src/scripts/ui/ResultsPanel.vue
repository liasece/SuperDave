<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';
import { yen } from './ui-format';

const props = defineProps<{
  deps: UiIconDeps;
  onBack(): void;
  onClose(): void;
}>();

const data = computed(() => uiProjection.results?.data ?? {});
const dead = computed(() => !!data.value.dead);
const caught = computed(() => {
  const raw = data.value.caught;
  return Array.isArray(raw) ? raw : [];
});
const total = computed(() => {
  const raw = data.value.total;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return caught.value.reduce((sum, c) => {
    const row = c && typeof c === 'object' ? (c as Record<string, unknown>) : {};
    return sum + (Number(row.price) || 0) * (Number(row.count) || 0);
  }, 0);
});
const leftovers = computed(() => {
  const parts: string[] = [];
  if (typeof data.value.oxygenLeft === 'number' && Number.isFinite(data.value.oxygenLeft)) {
    parts.push('剩余氧气 ' + Math.round(data.value.oxygenLeft) + ' 秒');
  }
  if (typeof data.value.hpLeft === 'number' && Number.isFinite(data.value.hpLeft)) {
    parts.push('剩余生命 ' + Math.round(data.value.hpLeft));
  }
  return parts.join(' · ');
});
function rowOf(c: unknown): Record<string, unknown> {
  return c && typeof c === 'object' ? (c as Record<string, unknown>) : {};
}
</script>

<template>
  <div
    v-if="uiProjection.panel.id === 'results'"
    class="overlay"
    style="position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;"
  >
    <div class="modal">
      <div class="modal-title" :style="dead ? { color: '#ff6b6b' } : undefined">
        <span>{{ dead ? '本次潜水失败了…鱼没带回家' : '潜水结算' }}</span>
      </div>
      <div class="modal-body">
        <template v-if="caught.length">
          <div class="result-list">
            <div
              v-for="(c, idx) in caught"
              :key="idx"
              class="result-row"
              :style="{ animationDelay: `${idx * 120}ms` }"
            >
              <UiIcon
                v-if="rowOf(c).id != null"
                :deps="props.deps"
                :icon-key="'fish:' + String(rowOf(c).id)"
                :width="26"
                :height="26"
                cls="result-icon"
                :label="rowOf(c).name != null ? String(rowOf(c).name) : String(rowOf(c).id || '?')"
                :style="{ animationDelay: `${idx * 120}ms` }"
              />
              <span class="result-name">{{ rowOf(c).name != null ? String(rowOf(c).name) : String(rowOf(c).id || '?') }}</span>
              <span class="result-count">×{{ Number(rowOf(c).count) || 0 }}</span>
              <span class="result-price">小计 {{ yen((Number(rowOf(c).price) || 0) * (Number(rowOf(c).count) || 0)) }}（单价 {{ yen(Number(rowOf(c).price) || 0) }}）</span>
            </div>
          </div>
          <div class="result-total">合计 {{ yen(total) }}</div>
        </template>
        <div v-else-if="!dead" style="opacity:0.75;">这次什么也没捞到…</div>
        <div v-if="leftovers" style="margin-top:10px;opacity:0.75;font-size:13px;">{{ leftovers }}</div>
        <div style="display:flex;justify-content:center;margin-top:16px;">
          <button type="button" class="btn btn-primary" @click="props.onBack">回船</button>
        </div>
      </div>
    </div>
  </div>
</template>
