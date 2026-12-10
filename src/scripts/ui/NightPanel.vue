<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import { yen } from './ui-format';

const props = defineProps<{ onContinue(): void }>();

const data = computed(() => uiProjection.night?.data ?? {});
const revenue = computed(() => Number(data.value.revenue) || 0);
const tips = computed(() => Number(data.value.tips) || 0);
const dishes = computed(() => Number(data.value.dishes) || 0);
const perfect = computed(() => Number(data.value.perfect) || 0);
const angry = computed(() => Number(data.value.angry) || 0);
const dayTitle = computed(() =>
  typeof data.value.day === 'number' && Number.isFinite(data.value.day)
    ? '第 ' + data.value.day + ' 天 · 打烊结算'
    : '打烊结算',
);

const shownRevenue = ref(0);
const shownTips = ref(0);
const shownDishes = ref(0);
const shownPerfect = ref(0);
const shownAngry = ref(0);
const debtText = ref('');
const popRevenue = ref(false);
const popTips = ref(false);
const popDishes = ref(false);
const popPerfect = ref(false);
const popAngry = ref(false);
const popDebt = ref(false);

const timers = new Set<ReturnType<typeof setTimeout>>();
const intervals = new Set<ReturnType<typeof setInterval>>();

function later(fn: () => void, delay: number): void {
  const id = setTimeout(() => {
    timers.delete(id);
    fn();
  }, delay);
  timers.add(id);
}

function animValue(
  setter: (v: number) => void,
  pop: (v: boolean) => void,
  from: number,
  to: number,
  delay: number,
): void {
  later(() => {
    const t0 = Date.now();
    const id = setInterval(() => {
      const t = Math.min(1, (Date.now() - t0) / 980);
      const e = 1 - Math.pow(1 - t, 2);
      setter(Math.round(from + (to - from) * e));
      if (t >= 1) {
        clearInterval(id);
        intervals.delete(id);
        setter(to);
        pop(true);
        later(() => pop(false), 504);
      }
    }, 46);
    intervals.add(id);
  }, delay);
}

onMounted(() => {
  animValue((v) => { shownRevenue.value = v; }, (v) => { popRevenue.value = v; }, 0, revenue.value, 0);
  animValue((v) => { shownTips.value = v; }, (v) => { popTips.value = v; }, 0, tips.value, 168);
  animValue((v) => { shownDishes.value = v; }, (v) => { popDishes.value = v; }, 0, dishes.value, 336);
  animValue((v) => { shownPerfect.value = v; }, (v) => { popPerfect.value = v; }, 0, perfect.value, 504);
  animValue((v) => { shownAngry.value = v; }, (v) => { popAngry.value = v; }, 0, angry.value, 672);

  if (typeof data.value.debt === 'number' && Number.isFinite(data.value.debt)) {
    const before = data.value.debt;
    const after = typeof data.value.debtAfter === 'number' && Number.isFinite(data.value.debtAfter)
      ? data.value.debtAfter
      : Math.max(0, before - (revenue.value + tips.value));
    debtText.value = yen(before) + ' → 还款后 ' + yen(before);
    later(() => {
      const t0 = Date.now();
      const id = setInterval(() => {
        const t = Math.min(1, (Date.now() - t0) / 1260);
        const e = 1 - Math.pow(1 - t, 2);
        const v = Math.round(before + (after - before) * e);
        debtText.value = yen(before) + ' → 还款后 ' + yen(v);
        if (t >= 1) {
          clearInterval(id);
          intervals.delete(id);
          debtText.value = yen(before) + ' → 还款后 ' + yen(after);
          popDebt.value = true;
          later(() => { popDebt.value = false; }, 504);
        }
      }, 46);
      intervals.add(id);
    }, 910);
  }
});

onBeforeUnmount(() => {
  timers.forEach((id) => clearTimeout(id));
  intervals.forEach((id) => clearInterval(id));
  timers.clear();
  intervals.clear();
});
</script>

<template>
  <div
    v-if="uiProjection.panel.id === 'night'"
    class="overlay"
    style="position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;"
  >
    <div class="modal">
      <div class="modal-title"><span>{{ dayTitle }}</span></div>
      <div class="modal-body">
        <div class="result-list">
          <div class="result-row" style="animation-delay:0ms;">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;animation-delay:0ms;">💰</span>
            <span class="result-name">今晚营业额</span>
            <span class="result-price" :class="{ 'done-pop': popRevenue }">{{ yen(shownRevenue) }}</span>
          </div>
          <div class="result-row" style="animation-delay:168ms;">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;animation-delay:168ms;">✦</span>
            <span class="result-name">小费</span>
            <span class="result-price" :class="{ 'done-pop': popTips }">{{ yen(shownTips) }}</span>
          </div>
          <div class="result-row" style="animation-delay:336ms;">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;animation-delay:336ms;">🍣</span>
            <span class="result-name">出菜数</span>
            <span class="result-price" :class="{ 'done-pop': popDishes }">{{ shownDishes }} 道</span>
          </div>
          <div class="result-row" style="animation-delay:504ms;">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;animation-delay:504ms;">★</span>
            <span class="result-name">完美料理</span>
            <span class="result-price" :class="{ 'done-pop': popPerfect }">{{ shownPerfect }} 道</span>
          </div>
          <div class="result-row" style="animation-delay:672ms;">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;animation-delay:672ms;">💢</span>
            <span class="result-name">生气离开的顾客</span>
            <span class="result-price" :class="{ 'done-pop': popAngry }">{{ shownAngry }} 位</span>
          </div>
          <div v-if="debtText" class="result-row">
            <span class="result-name">当前债务</span>
            <span class="result-price" :class="{ 'done-pop': popDebt }">{{ debtText }}</span>
          </div>
        </div>
        <div style="display:flex;justify-content:center;margin-top:16px;">
          <button type="button" class="btn btn-primary" @click="props.onContinue">继续</button>
        </div>
      </div>
    </div>
  </div>
</template>
