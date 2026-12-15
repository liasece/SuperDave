<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';
import { yen } from './ui-format';

const props = defineProps<{
  deps: UiIconDeps;
  onBack(): void;
  onTravel(target: string): void;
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
    class="overlay"
    style="position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;"
  >
    <div class="modal">
      <div class="modal-title" :style="dead ? { color: '#ff6b6b' } : undefined">
        <span>{{ dead ? '本次潜水失败了…鱼没带回家' : '潜水结算' }}</span>
      </div>
      <div class="modal-body">
        <template v-if="caught.length">
          <div class="result-list" style="max-height:196px;overflow:auto">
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
              <span class="result-price">{{ '★'.repeat(Number(rowOf(c).stars)||2) }}　基础价 {{ yen(Number(rowOf(c).price) || 0) }} / 条</span>
            </div>
          </div>
          <div v-if="!dead" class="result-total">渔获估值 {{ yen(total) }} <small>{{ data.overflow ? '（含星级，已有 ' + data.overflow + ' 条溢出折现）' : '（含星级，未出售）' }}</small></div>
        </template>
        <div v-else-if="!dead" style="opacity:0.75;">这次什么也没捞到…</div>
        <div v-if="leftovers" style="margin-top:10px;opacity:0.75;font-size:13px;">{{ leftovers }}</div>
        <div v-if="data.debtLeft != null" class="landing">
          <p>潜水现金 {{ yen(Number(data.cash)||0) }}　实际还债 {{ yen(Number(data.toDebt)||0) }}　钱包增加 {{ yen(Number(data.toCash)||0) }}　余债 {{ yen(Number(data.debtLeft)) }}</p>
          <p v-if="data.goals">{{ data.goals }}</p>
          <p>{{ data.meals ? '今晚可做 ' + data.meals : (data.canDive ? '今晚还缺食材。你可以回港整理冰柜，或再出海补货。' : '今天的潜水次数已用完。你可以去养鱼场取鱼，或去店里结算休业。') }}</p>
          <p v-if="data.challenge">首领挑战每天一次。无论胜负，之前入柜的渔获都会保留。</p>
          <p v-if="data.bossId && !data.bossKilled">今天的挑战已结束。下次出海还可以再试。</p>
        </div>
        <div style="display:flex;justify-content:center;gap:12px;margin-top:16px;">
          <button type="button" class="btn btn-primary" @click="props.onBack">{{ data.challenge ? '挑战' + data.challenge : '去寿司店备菜' }}</button>
          <button v-if="data.challenge" class="btn" @click="onTravel('restaurant')">直接备菜</button>
          <button v-if="data.canDive && (!data.meals || data.dead || data.needsSurvey)" class="btn" @click="onTravel('dive')">补潜一次</button>
          <button v-if="data.debtLeft != null" class="btn" @click="onTravel('hub')">回港整备</button>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.landing {color:#c2ebef;font-size:16px;border-top:1px solid #507186;margin-top:14px}
.landing p {margin:10px 0}
.landing p:nth-child(2) {color:#ffda7b}
</style>
