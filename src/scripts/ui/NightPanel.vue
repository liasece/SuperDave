<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import { LEGS } from '../data/voyages';
import { yen } from './ui-format';

const props = defineProps<{ onContinue(): void; onTravel(target: string): void }>();

const data = computed(() => uiProjection.night?.data ?? {});
const report = computed(() => data.value.voyage as {index:number;mask:number;bonus:number;coins:number;trust:number;passed:boolean;customers:number;serviceBest:number} | undefined);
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

// 收益、客人数和债务必须同时显示同一笔结算，不能让计数动画暂时给出不同的账单。
const debtText = computed(() => {
  const before = data.value.debtBefore ?? data.value.debt;
  const left = data.value.debtLeft ?? data.value.debtAfter;
  return typeof before === 'number' && typeof left === 'number' ? yen(before) + ' → 还款后 ' + yen(left) + (data.value.interest ? '（含利息）' : '') : '';
});
</script>

<template>
  <div
    class="overlay"
    style="position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;"
  >
    <div class="modal">
      <div class="modal-title"><span>{{ dayTitle }}</span></div>
      <div class="modal-body">
        <div class="result-list">
          <div class="result-row">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;">💰</span>
            <span class="result-name">今晚营业额</span>
            <span class="result-price">{{ yen(revenue) }}</span>
          </div>
          <div class="result-row">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;">✦</span>
            <span class="result-name">小费</span>
            <span class="result-price">{{ yen(tips) }}</span>
          </div>
          <div class="result-row">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;">🍣</span>
            <span class="result-name">出菜数</span>
            <span class="result-price">{{ dishes }} 道</span>
          </div>
          <div class="result-row">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;">★</span>
            <span class="result-name">完美料理</span>
            <span class="result-price">{{ perfect }} 道</span>
          </div>
          <div class="result-row">
            <span class="result-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px;">💢</span>
            <span class="result-name">生气离开的顾客</span>
            <span class="result-price">{{ angry }} 位</span>
          </div>
          <div v-if="debtText" class="result-row">
            <span class="result-name">结算前后债务</span>
            <span class="result-price">{{ debtText }}</span>
          </div>
        </div>
        <p class="accounts">偿还 {{ yen(Number(data.toDebt)||0) }}　利息 +{{ yen(Number(data.interest)||0) }}　经营留存 +{{ yen(Number(data.keep)||0) }}</p>
        <div v-if="report" class="log">
          <b>{{ LEGS[report.index].name }}　{{ report.passed ? '航次完成 · 奖励 +' + yen(report.bonus) + '　鲛人币 +' + report.coins + (report.trust ? '　信任度 +1' : '') : '进度已保存' }}</b>
          <p>{{ report.mask & 1 ? '✓' : '○' }} 调查　{{ report.mask & 2 ? '✓' : '○' }} 渔获或摄影　{{ report.mask & 4 ? '✓' : '○' }} 晚市　已结账 {{ report.customers }} 位</p>
          <span v-if="!report.passed">下次请集齐两枚印章，并让至少一位客人结账。</span>
          <span v-else-if="LEGS[report.index+1]">下一航次　{{ LEGS[report.index+1].name }}</span>
          <span v-else-if="!data.finale">航线已全部完成。你可以继续经营，在鱼市用现金结清余债。</span>
        </div>
        <div style="display:flex;justify-content:center;gap:14px;margin-top:16px;">
          <button type="button" class="btn btn-primary" @click="props.onContinue">{{ data.finale ? '继续' : '回港整备' }}</button>
          <button v-if="data.finale === false" class="btn" @click="props.onTravel('sleep')">休息到明早</button>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.accounts,.log {font-size:16px;line-height:1.6;margin:10px 0;color:#c4ecf5}
.log {padding:10px 16px;background:#103e50;border-radius:10px}
.log b {color:#ffd66f}
.log p {margin:0}
</style>
