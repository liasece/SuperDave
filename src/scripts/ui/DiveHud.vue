<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';
import { diveHudExt, type DiveHudExtState } from './ui-facade';

/* 扩展字段走 facade 的 diveHudExt 单点入口（见 ui-facade 顶部，#46/#59/#175）：
 * oxygenRatio 供盘色插值，weaponIcon 供主武器槽图标，两字段主代理整合后应并入 DiveHudState。 */
const hudExt = computed<DiveHudExtState>(() => diveHudExt());

const props = defineProps<{ deps: UiIconDeps; onEndDive?: () => void }>();

const hud = computed(() => uiProjection.diveHud);
/* 整组显隐（#65/#209）：结算面板打开时 facade 已把 diveHud.visible 写 false，
 * 这里再兜一层 resultsOpen，是为了防御主控在 results 状态下仍短暂喂一帧 hud 数据时
 * 结束键与捕获卡浮到结算面板上；顶部横条已删除，不再存在「停喂数据才消失」的旧生命周期。 */
const resultsOpen = computed(() => uiProjection.results !== null || uiProjection.panel.id === 'results');
/* 顶部七项横条降级为调试开关（#47）：原作唯一常驻数值区是左下盘，正式构建默认不渲染顶条；
 * 开发期可用 ?debugHud=1 打开顶条做数值对照，公式仍读同一份 diveHud 投影，不另喂数据。 */
const debugTopHud = computed(() => {
  try {
    return new URLSearchParams(window.location.search).get('debugHud') === '1';
  } catch {
    return false;
  }
});
const o2Ratio = computed(() => {
  const r = hudExt.value.oxygenRatio;
  if (typeof r === 'number' && Number.isFinite(r)) return clamp01(r);
  const max = hud.value.oxygenMax || 100;
  return clamp01(hud.value.oxygen / max);
});
const o2Width = computed(() => (o2Ratio.value * 100).toFixed(1) + '%');
const o2Text = computed(() => Math.round(hud.value.oxygen));
/* 盘色三段连续插值（#59/#202）：ratio=1 青、0.5 橙、0 正红，RGB 线性插值写成脚本变量，
 * 模板只消费 ringColor，不再用 hue-rotate 滤镜转色。常态锚回暗红描边由 .dive-o2-ring
 * 的边框色承担，插值色只管弧线填充。 */
function clamp01(n: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
}
function mixRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const k = clamp01(t);
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `rgb(${r},${g},${bl})`;
}
const ringColor = computed(() => {
  const r = o2Ratio.value;
  const RED: [number, number, number] = [229, 57, 53];
  const ORANGE: [number, number, number] = [255, 152, 0];
  const CYAN: [number, number, number] = [63, 169, 255];
  if (r >= 0.5) return mixRgb(ORANGE, CYAN, (r - 0.5) / 0.5);
  return mixRgb(RED, ORANGE, r / 0.5);
});
const ringBackground = computed(
  () => `conic-gradient(${ringColor.value} ${o2Width.value}, rgba(13,38,54,0.92) 0)`,
);
const depthText = computed(() => (hud.value.depthText && hud.value.depthText !== '0.0') ? hud.value.depthText : String(hud.value.depth));
/* 载重一位小数（#188）：与深度同精度；上限兜底用机制值 185（#189），演示刻度 30 不再当真实上限。 */
const carryWeightText = computed(() => `${(hud.value.carryWeight || 0).toFixed(1)}`);
const carryCapText = computed(() => `${(hud.value.carryCap > 0 ? hud.value.carryCap : 185).toFixed(1)}`);
/* carryRatio 原先供顶条载重条使用；顶条降级后不再需要，但保留给调试条与后续满载变色复用。 */
void computed(() => (hud.value.carryCap > 0 ? Math.min(1, hud.value.carryWeight / hud.value.carryCap) : 0));
/* 三槽标题与键标（#176/#180/#183/#184/#185）：槽语义对齐武器池——鱼叉槽 / 副位 / 主枪；
 * 键标做可替换层：PC 用圆三角叉字母，默认按图 07 的 PC 布局渲染 C/R/Tab，
 * 手柄布局由 ?input=pad 打开以验证同框换标（真实输入设备检测归水下域，见跨文件规格）。 */
const gamepadMode = computed(() => {
  try {
    return new URLSearchParams(window.location.search).get('input') === 'pad';
  } catch {
    return false;
  }
});
const slotTau = computed(() => (gamepadMode.value ? '△' : 'Tab'));
const slotCircle = computed(() => (gamepadMode.value ? '○' : 'C'));
const slotCross = computed(() => (gamepadMode.value ? '✕' : 'R'));
/* DebugNav 与静音/像素徽（#420/#421/#422）：这些是开发期控件，正式构建（production）不渲染；
 * 本组件只负责声明意图，App.vue 里的实际 DOM 仍需由其 owner 加同款 import.meta.env.PROD 守卫，
 * 见回执跨文件规格。这里声明正式构建意图，潜水段内不额外渲染任何调试徽。 */
const isProdBuild = computed(() => import.meta.env.PROD === true);
void isProdBuild;
/* 捕获卡（截图左上）：capture() 写入投影后组件自己计时退场，连点捕获换新卡时重置计时。 */
const card = computed(() => uiProjection.captureCard);
const cardAge = ref(0);
let cardShownAt = 0;
let cardTimer: ReturnType<typeof setInterval> | null = null;
/* 演示退场时长 4.2 秒（#52/#395）：原作未确认多卡策略，确认排队或覆盖前不改此常量，
 * 但 EffectsLayer 的 zone 横幅已与捕获卡互斥，见那边的优先级说明。 */
const cardVisible = computed(() => !!card.value && cardAge.value < 4.2);
watch(
  () => card.value?.key,
  (k) => {
    if (k == null) return;
    cardShownAt = Date.now();
    cardAge.value = 0;
    if (cardTimer) clearInterval(cardTimer);
    cardTimer = setInterval(() => {
      cardAge.value = (Date.now() - cardShownAt) / 1000;
      if (cardAge.value >= 4.2 && cardTimer) { clearInterval(cardTimer); cardTimer = null; }
    }, 100);
  },
  { immediate: true },
);
onBeforeUnmount(() => { if (cardTimer) clearInterval(cardTimer); });
const cardStars = computed(() => Array.from({ length: 3 }, (_, i) => card.value ? i < card.value.stars : false));
</script>

<template>
  <div
    v-if="hud.visible"
    style="position:absolute;inset:0;pointer-events:none;z-index:10;"
  >
    <!-- 捕获提示卡（截图左上）：黄黑斜切卡，鱼名 + Rank + 星级 + 公斤 + NEW 角标；
         画法与原作一致：上半黄下半白、左缘斜切出图标口，NEW 红章压在右上转角。 -->
    <div v-if="cardVisible && card" class="capture-card" :key="card.key">
      <div class="capture-card-top">
        <span class="capture-fish-thumb">
          <UiIcon :deps="props.deps" :icon-key="'fish:' + card.fishId" :width="30" :height="30" :label="card.name" />
        </span>
        <span class="capture-card-name">{{ card.name }}</span>
      </div>
      <div class="capture-card-bottom">
        <span class="capture-rank">Rank{{ card.rank }}</span>
        <span class="capture-quality-slot" :class="'quality-' + card.stars" aria-hidden="true">
          <span v-for="(on, i) in cardStars" :key="i" :class="{ on }">★</span>
        </span>
        <span class="capture-kg">▣ {{ card.kgText }}</span>
      </div>
      <span v-if="card.isNew" class="capture-new">NEW</span>
    </div>

    <!-- 顶部横条（#47/#54/#55/#56/#57/#58/#62/#63/#210）：正式构建默认隐藏，只保留
         ?debugHud=1 调试开关做数值对照；冰柜（结算归属）、爱心（氧气即血）、计时（潜水不限时）
         只在调试条里出现，不进正式 HUD。样式类名保留给 style.css 的全局规则复用。 -->
    <div
      v-if="debugTopHud && !resultsOpen"
      class="hud dive-top-hud"
      style="position:absolute;top:0;left:0;right:0;z-index:10;"
    >
      <div :class="['hud-item', { 'o2-low': hud.oxygenCrit }]">
        <UiIcon :deps="props.deps" icon-key="ui:icon_oxygen" :width="20" :height="20" />
        <div
          class="hud-bar"
          style="width:150px;height:12px;border-radius:6px;overflow:hidden;background:rgba(255,255,255,0.22);"
        >
          <div
            :class="['hud-bar-fill', { low: hud.oxygenLow, critical: hud.oxygenCrit }]"
            :style="{ width: o2Width, height: '100%', transition: 'width .25s linear' }"
          />
        </div>
      </div>
      <div class="hud-item"><span>深度 {{ hud.depth }}m</span></div>
      <div class="hud-item">
        <UiIcon :deps="props.deps" icon-key="ui:icon_chest" :width="18" :height="18" />
        <span>{{ hud.ice }}/{{ hud.iceMax }}</span>
      </div>
      <div v-if="hud.hasCarry" :class="['hud-item', { 'carry-full': hud.carryFull }]">
        <span>{{ hud.carryText }}</span>
      </div>
      <div class="hud-item" :style="{ opacity: hud.timeDim ? '0.55' : '' }">
        <span>{{ hud.timeText }}</span>
      </div>
    </div>

    <!-- 右上小控键组（#50/#206/#207）：原作潜水独有，两侧黑底圆角小键（十字与对勾），
         尺寸极小，只在潜水进行中渲染；纯展示件，不绑点击语义，真键位由水下域接线。 -->
    <div v-if="!resultsOpen" class="dive-mini-controls" aria-hidden="true">
      <span class="dive-mini-btn" title="方向">✚</span>
      <span class="dive-mini-btn" title="确认">✓</span>
    </div>

    <!-- 左下氧气深度盘（#47/#59/#60/#61/#201/#202）：唯一常驻数值区。
         盘内只留纯数字（去 O₂ 前缀），圆环按 ratio 做红橙青 RGB 插值；
         右侧信息板与圆盘合为一个深蓝灰容器，gap 收至 0 做到紧贴，斜切角拼合。 -->
    <div class="dive-o2-panel">
      <div
        class="dive-o2-ring"
        :class="{ low: hud.oxygenLow, critical: hud.oxygenCrit }"
        :style="{ background: ringBackground }"
      >
        <div class="dive-o2-core">
          <span class="dive-o2-num" :class="{ crit: hud.oxygenCrit }">{{ o2Text }}</span>
        </div>
      </div>
      <div class="dive-depth-stack" :class="{ 'carry-full-state': hud.carryFull }">
        <span class="dive-depth-zone">{{ hud.depthZoneLabel || hud.zone || 'Normal Depth' }}</span>
        <span class="dive-depth-num"><span class="dive-depth-arrow">▸</span> {{ depthText }}<span class="dive-depth-unit">米</span></span>
        <span class="dive-carry" :class="{ full: hud.carryFull }">▣ {{ carryWeightText }}/{{ carryCapText }}公斤</span>
      </div>
    </div>

    <!-- 右下武器三槽（#49/#175/#176/#181/#182/#183/#184/#185/#387/#388/#389/#390/#411）：
         语义对齐武器池——鱼叉槽（灰底圆键标）/ 副位（有工具显灰、无工具显青蓝空槽）/ 主枪（橙黄底）；
         键标走可替换层（PC 圆三角叉字母 / 手柄符号同框换标），Lv 统一槽内小字。 -->
    <div class="dive-weapon-bar">
      <div class="dive-weapons-row">
        <div class="dive-weapon-slot slot-aux" :title="'鱼叉'">
          <span class="dive-weapon-key">{{ slotCircle }}</span>
          <UiIcon :deps="props.deps" icon-key="ui:icon_harpoon" :width="30" :height="30" label="鱼叉" />
          <span class="dive-weapon-lv">Lv.1</span>
        </div>
        <div
          class="dive-weapon-slot"
          :class="hud.toolIcon ? 'slot-aux' : 'slot-empty'"
          :title="hud.toolName || '副位'"
        >
          <span class="dive-weapon-key">{{ slotTau }}</span>
          <UiIcon v-if="hud.toolIcon" :deps="props.deps" :icon-key="hud.toolIcon" :width="30" :height="30" :label="hud.toolName || '副位'" />
          <span v-else class="dive-weapon-empty-label">空</span>
        </div>
        <div class="dive-weapon-slot slot-main" :title="hud.weaponName || '主武器'">
          <span class="dive-weapon-key">{{ slotCross }}</span>
          <UiIcon v-if="hudExt.weaponIcon" :deps="props.deps" :icon-key="hudExt.weaponIcon" :width="30" :height="30" :label="hud.weaponName || '主武器'" />
          <span v-else class="dive-weapon-glyph">🔱</span>
          <span class="dive-weapon-lv">Lv.{{ hud.weaponLevel }}</span>
        </div>
      </div>
      <div class="dive-weapon-switch-hints">
        <span>L1</span>
        <span class="dive-weapon-switch-mid">切换</span>
        <span>R1</span>
      </div>
    </div>

  <!-- 结束本次潜水（#50/#208/#418/#419）：从右下武器区降级为右上小控键组下缘的小键，
       去箭头改纯文字，title 与 .stop 双保险保留；正式分工上也应收进暂停面板，
       这里先占位小键避免与武器槽抢同一块屏幕，见回执跨文件规格。 -->
  <button
    v-if="!resultsOpen"
    type="button"
    class="btn btn-ghost dive-end-btn"
    title="结束本次潜水，保留渔获并结算"
    @click.stop="props.onEndDive?.()"
  >结束潜水</button>
  </div>
</template>

<style scoped>
/* 捕获卡：与截图同构——上黄下白、左缘斜切、右上 NEW 红章。
 * 宽度 256px 约屏宽五分之一（#51）：基准画布宽 1280 时 256 正好五分之一；
 * 位置贴左上（left 18 / top 18 与左下盘同边距口径），顶条已降为调试后不再下移避让。 */
.capture-card {
  position: absolute; left: 18px; top: 18px; width: 256px;
  clip-path: polygon(0 0, 100% 0, 88% 100%, 0 100%);
  filter: drop-shadow(0 6px 14px rgba(0,0,0,0.45));
  animation: capture-in .28s ease-out;
}
.capture-card-top {
  /* 平涂黄条（#196）：#FFD84D 是原作最高优先级黄，渐变会把卡面压暗一格。 */
  background: #FFD84D;
  padding: 8px 52px 6px 10px; display: flex; align-items: center; gap: 8px;
}
.capture-fish-thumb {
  display: inline-flex; align-items: center; justify-content: center;
  width: 34px; height: 34px; flex-shrink: 0;
  background: rgba(255,255,255,.82); border-radius: 8px;
}
.capture-card-name { font-size: 22px; font-weight: 800; color: #1c1402; letter-spacing: .02em; }
.capture-card-bottom {
  background: linear-gradient(180deg,#ffffff,#dcebf5);
  padding: 6px 64px 10px 16px; display: flex; align-items: center; gap: 10px;
  /* 底部三项必须同一行：Rank1 + 星级槽 + 「3 公斤」在 256px 卡内居中挤压时，
   * 旧布局会把「公斤」挤成纵向逐字换行（probe14 实测卡高 156px、公斤竖叠）。
   * 子项禁收缩并把公斤字号收一档，避免再逐字折行。 */
  flex-wrap: nowrap;
}
.capture-rank { font-size: 20px; font-weight: 800; color: #2a4a63; flex-shrink: 0; white-space: nowrap; }
/* 品质色阶底标（#192/#397）：星数同源于 card.stars，这里只按档位换底色，
 * 不另查一张色表——档位缺省时回退到灰蓝底，星字仍由本槽 text 承担。 */
.capture-quality-slot {
  display: inline-flex; align-items: center; gap: 2px;
  padding: 2px 8px; border-radius: 8px; background: rgba(42,74,99,.14);
  color: #b9c9d4; font-size: 16px; letter-spacing: 1px;
  flex-shrink: 0; white-space: nowrap;
}
.capture-quality-slot .on { color: #f5b921; }
.capture-quality-slot.quality-1 { background: rgba(120,150,170,.22); }
.capture-quality-slot.quality-2 { background: rgba(255,180,60,.22); }
.capture-quality-slot.quality-3 { background: rgba(255,184,32,.32); }
.capture-kg { font-size: 17px; font-weight: 700; color: #2a4a63; flex-shrink: 0; white-space: nowrap; }
.capture-new {
  position: absolute; right: 6px; top: 2px;
  background: #e53935; color: #fff; font-size: 11px; font-weight: 800;
  padding: 3px 8px; border-radius: 10px; transform: rotate(8deg);
  box-shadow: 0 2px 6px rgba(0,0,0,.35);
}
@keyframes capture-in { from { opacity: 0; transform: translateX(-24px); } to { opacity: 1; transform: none; } }

/* 左下氧气深度盘（#60/#199/#200）：圆盘与信息板同属一个深蓝灰容器，gap=0 紧贴，
 * 板用斜切角与盘边拼合，不再是独立圆角小板。盘径 128px 为演示值（720 画高下约六分之一），
 * 正式径需截图对位后定表，见回执待核项。 */
.dive-o2-panel {
  position: absolute; left: 18px; bottom: 18px;
  display: flex; align-items: stretch; gap: 0;
  background: rgba(4,22,34,.82);
}
.dive-o2-ring {
  width: 128px; height: 128px; border-radius: 50%;
  padding: 9px; box-sizing: border-box; flex-shrink: 0;
  /* 常态正红描边（#202）：盘外框是暗红系，弧线填充色由脚本三色插值承担。 */
  border: 3px solid #b03a3a;
  box-shadow: 0 8px 24px rgba(0,0,0,.45), inset 0 0 0 2px rgba(255,255,255,.25);
}
.dive-o2-ring.low { border-color: #e53935; }
.dive-o2-ring.critical { border-color: #ff2d2d; border-width: 4px; }
.dive-o2-core {
  width: 100%; height: 100%; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #14384f, #071a29 70%);
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
}
.dive-o2-num { color: #fff; font-size: 34px; font-weight: 900; line-height: 1; text-shadow: 0 2px 8px rgba(0,0,0,.6); }
.dive-o2-num.crit { color: #ff5252; }
.dive-depth-stack {
  display: flex; flex-direction: column; justify-content: center; gap: 2px;
  background: rgba(13,38,54,.92); border: 1px solid rgba(159,216,255,.22);
  border-left: none; border-radius: 0 14px 14px 0;
  padding: 8px 14px 8px 12px;
  clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%, 12px 50%);
}
.dive-depth-stack.carry-full-state { border-color: rgba(255,183,77,.7); }
.dive-depth-zone { color: #9fd8ff; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
.dive-depth-num { color: #fff; font-size: 30px; font-weight: 900; line-height: 1.05; }
.dive-depth-arrow { color: #ff8a80; font-size: 16px; vertical-align: middle; }
.dive-depth-unit { font-size: 16px; margin-left: 2px; }
.dive-carry { color: #cfeaff; font-size: 15px; font-weight: 700; }
.dive-carry.full { color: #ffb74d; }

/* 右下武器三槽（#49/#387）：70px 宽与底部 72px 为演示布局，像素缩放域统一后需重定表；
 * 斜切角取代圆角，键标圆贴槽角（#184/#185），底色分工：灰=副位、黄=主武器、青蓝=空槽。 */
.dive-weapon-bar {
  position: absolute; right: 18px; bottom: 72px;
  display: flex; flex-direction: column; align-items: flex-end; gap: 4px;
}
.dive-weapons-row { display: flex; gap: 10px; align-items: flex-end; }
.dive-weapon-slot {
  width: 84px; height: 64px;
  clip-path: polygon(0 8px, 8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%);
  display: flex; align-items: center; justify-content: center; position: relative;
  box-shadow: 0 6px 18px rgba(0,0,0,.4);
  border: none;
}
.dive-weapon-slot.slot-aux { background: #5b6b76; }
.dive-weapon-slot.slot-main { background: #f5a623; }
.dive-weapon-slot.slot-empty { background: #1e6f8e; }
.dive-weapon-key {
  position: absolute; left: 5px; top: 5px;
  width: 20px; height: 20px; border-radius: 50%;
  background: rgba(0,0,0,.55); color: #fff;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 10px; font-weight: 800; line-height: 1;
}
.dive-weapon-glyph { font-size: 30px; line-height: 1; }
.dive-weapon-empty-label { color: #cfeaff; font-size: 20px; font-weight: 800; }
.dive-weapon-lv {
  position: absolute; right: 4px; bottom: 3px;
  font-size: 11px; font-weight: 800; color: #ffd166;
  background: rgba(0,0,0,.55); padding: 1px 5px; border-radius: 6px;
}
.dive-weapon-switch-hints {
  display: flex; gap: 8px; align-items: center;
  font-size: 10px; font-weight: 800; color: #cfeaff;
  background: rgba(4,22,34,.72); padding: 2px 8px; border-radius: 6px;
}
.dive-weapon-switch-mid { color: #9fd8ff; font-weight: 600; }
/* 右上小控键组（#207）：极小黑底圆角，潜水段常驻；尺寸表为演示值，与右上现存
 * 音效/像素徽在 App.vue 里的自创键同区，正式对位后二选一，见回执规格。 */
.dive-mini-controls {
  position: absolute; top: 18px; right: 18px;
  display: flex; gap: 8px; pointer-events: none; z-index: 10;
}
.dive-mini-btn {
  width: 34px; height: 34px; border-radius: 10px;
  background: rgba(0,0,0,.62); color: #fff; font-size: 16px;
  display: inline-flex; align-items: center; justify-content: center;
}
.dive-end-btn {
  position: absolute; top: 60px; right: 18px; z-index: 10;
  pointer-events: auto; font-size: 12px; padding: 4px 10px;
}
.dive-top-hud { opacity: .92; }
</style>
