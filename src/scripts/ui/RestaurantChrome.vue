<script setup lang="ts">
/**
 * 店面外壳（图03/05/09，菜单域 #94/#274-#283）：顶部三件（金币 / 账号好评条 /
 * COOKSTA 气泡）、开始营业横幅与大黄按钮、底部五宫格。
 * 只读 uiProjection.restaurantChrome（唯一状态源，骨架域/组合根写投影），
 * 点格只走 ui-panels 的 invokeRestaurantTab + 本组件 onTab 透传 prop，不持有
 * 第二套状态。锁死态拦点不回调；dim 让位态仍可点（营业中菜单/食材之外的
 * 子系统点开由宿主裁决，组件只负责呈现让位压暗）。
 * 本文件不打开任何面板：'menu' 格的实际打开是宿主写 panel.id='menu' 的责任
 * （规格见回执），组件只发出 tab 事件。
 */
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import { fmt, yen } from './ui-format';
import { invokeRestaurantTab } from './ui-panels';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';
import type { GameData } from '../support/types';

const props = defineProps<{
  deps: UiIconDeps;
  data?: GameData;
  /** 透传给宿主的点格回调（可选；ui-panels 回调是主通道，prop 为 App 挂载处捷径）。 */
  onTab?(tabId: string): void;
  /** 点开始营业横幅/大黄按钮（可选；未传时组件改发 restaurant tab 'menu'）。 */
  onStartService?(): void;
  /** 点头部 COOKSTA 气泡（可选；未传时发 tab 'research'）。 */
  onOpenResearch?(): void;
}>();

const chrome = computed(() => uiProjection.restaurantChrome);
const goodReviewFill = computed(() => {
  const c = chrome.value;
  if (c.goodReviewTarget == null || c.goodReviewTarget <= 0) return 0;
  return Math.min(1, Math.max(0, c.goodReviews / c.goodReviewTarget));
});
const goodReviewText = computed(() => {
  const c = chrome.value;
  return c.goodReviewTarget != null
    ? `${fmt(c.goodReviews)}/${fmt(c.goodReviewTarget)}`
    : fmt(c.goodReviews);
});
const TAB_ICONS: Record<string, string> = {
  menu: 'ui:sushi_nigiri',
  research: 'ui:icon_material',
  staff: 'chars:customer_a_daily',
  ingredients: 'fish:sardine',
  decor: 'ui:icon_amulet',
};
const TAB_ICON_LABELS: Record<string, string> = {
  menu: '菜单', research: '研究', staff: '员工', ingredients: '食材', decor: '装修',
};

function clickTab(tabId: string, visual: string): void {
  if (visual === 'locked') return; // 锁死态拦点（图09），不发事件
  // 单通道：宿主由 App 的 onTab 接线；只有宿主没有接线时才走 ui-panels 桥接，
  // 否则一次点击会两次打开菜单，第一遍已写的投影再被第二遍当场重写为无限重渲染。
  if (props.onTab) props.onTab(tabId);
  else invokeRestaurantTab(tabId);
}
function clickStartService(): void {
  if (props.onStartService) props.onStartService();
  else clickTab('menu', 'lit');
}
function clickBubble(): void {
  if (props.onOpenResearch) props.onOpenResearch();
  else clickTab('research', 'lit');
}
</script>

<template>
  <div v-if="chrome.visible" class="rc-root">
    <!-- 头部三件：金币 / #bancho_sushi 账号卡+好评条 / COOKSTA 气泡（图03 同位） -->
    <header class="rc-top">
      <div class="rc-cash" aria-label="店铺金币">
        <UiIcon :deps="props.deps" icon-key="ui:icon_money" :width="20" :height="20" label="金" />
        <span>{{ yen(chrome.cash) }}</span>
      </div>
      <div class="rc-account" aria-label="店铺账号与好评">
        <UiIcon :deps="props.deps" icon-key="chars:customer_a_daily" :width="28" :height="28" label="店" />
        <span class="rc-account-name">#bancho_sushi</span>
        <span class="rc-review-track" role="progressbar" :aria-valuenow="chrome.goodReviews" :aria-valuemax="chrome.goodReviewTarget ?? undefined">
          <span class="rc-review-fill" :style="{ width: Math.round(goodReviewFill * 100) + '%' }" />
        </span>
        <span class="rc-review-text">{{ goodReviewText }}</span>
        <small class="rc-level">店级 Lv.{{ chrome.cookstaLevel }}</small>
      </div>
      <button
        type="button"
        class="rc-bubble"
        :class="{ lit: chrome.cookstaBubbleLit }"
        :aria-label="chrome.cookstaBubbleLit ? '可升级，打开 COOKSTA 查看' : 'COOKSTA'"
        @click="clickBubble"
      >
        <UiIcon :deps="props.deps" icon-key="ui:icon_bubble" :width="20" :height="20" label="研" />
        <span>可升级！！打开 COOKSTA 应用查看吧！！（火 {{ chrome.cookingFire }}）</span>
      </button>
    </header>

    <!-- 开始营业横幅 + 大黄营业按钮（图03 双入口同源，pending/opening 显示） -->
    <div v-if="chrome.bannerVisible" class="rc-banner-wrap">
      <button type="button" class="rc-banner" @click="clickStartService">
        <UiIcon :deps="props.deps" icon-key="ui:sushi_nigiri" :width="22" :height="22" label="店" />
        <span>{{ chrome.bannerText || '开始营业' }}</span>
      </button>
      <button type="button" class="rc-start" @click="clickStartService">营业</button>
    </div>

    <!-- 底部五宫格（四态只读：lit 可点 / dim 让位压暗 / locked 锁死灰，N 角标） -->
    <nav class="rc-tabs" :data-mode="chrome.mode" aria-label="经营导航">
      <button
        v-for="tab in chrome.tabs"
        :key="tab.id"
        type="button"
        class="rc-tab"
        :class="['rc-tab-' + tab.visual]"
        :disabled="tab.visual === 'locked'"
        :aria-label="tab.label + (tab.visual === 'locked' ? '（已锁）' : '')"
        @click="clickTab(tab.id, tab.visual)"
      >
        <span v-if="tab.badgeN" class="rc-badge">N</span>
        <UiIcon
          :deps="props.deps"
          :icon-key="TAB_ICONS[tab.id]"
          :width="36"
          :height="36"
          :label="TAB_ICON_LABELS[tab.id] ?? tab.label"
          :style="tab.visual !== 'lit' ? { filter: 'grayscale(1) brightness(0.6)' } : undefined"
        />
        <span class="rc-tab-label">{{ tab.label }}</span>
        <span v-if="tab.visual === 'locked'" class="rc-lock" aria-hidden="true">🔒</span>
      </button>
    </nav>
  </div>
</template>

<style scoped>
.rc-root { position: absolute; inset: 0; pointer-events: none; font-size: 14px; }
.rc-top {
  position: absolute;
  top: 10px;
  left: 12px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  pointer-events: none;
}
.rc-cash, .rc-account, .rc-bubble {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(8, 32, 48, 0.92);
  border: 2px solid rgba(120, 200, 230, 0.35);
  color: #e7f6f8;
  padding: 6px 12px;
  clip-path: polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%);
}
.rc-cash { font-weight: 700; color: #ffcf5c; min-width: 130px; }
.rc-account { flex: 1; max-width: 460px; }
.rc-account-name { font-weight: 700; color: #ffd84d; }
.rc-review-track {
  flex: 1;
  height: 10px;
  min-width: 90px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.35);
  overflow: hidden;
}
.rc-review-fill { display: block; height: 100%; background: #ff7eb6; transition: width 0.3s ease; }
.rc-review-text { color: #ffb3d1; font-weight: 700; }
.rc-level { color: #9fc6da; }
.rc-bubble { cursor: pointer; font-size: 12px; max-width: 340px; text-align: left; opacity: 0.85; }
.rc-bubble.lit { opacity: 1; border-color: #ffd84d; color: #ffd84d; animation: rc-bubble-pulse 1.6s ease-in-out infinite; }
@keyframes rc-bubble-pulse { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
@media (prefers-reduced-motion: reduce) { .rc-bubble.lit { animation: none; } }
.rc-banner-wrap {
  position: absolute;
  top: 34%;
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  pointer-events: none;
}
.rc-banner {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  background: linear-gradient(180deg, #7a4a20, #54330f);
  color: #ffd84d;
  border: 2px solid #ffd84d;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: 6px;
  padding: 10px 56px;
  cursor: pointer;
  clip-path: polygon(20px 0, 100% 0, calc(100% - 20px) 100%, 0 100%);
}
.rc-start {
  pointer-events: auto;
  background: linear-gradient(180deg, #ffd97a, #f5a623);
  color: #4a2c00;
  border: 2px solid #b8860b;
  font-size: 20px;
  font-weight: 700;
  padding: 8px 44px;
  border-radius: 999px;
  cursor: pointer;
}
.rc-tabs {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  justify-content: center;
  gap: 10px;
  padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
  background: linear-gradient(180deg, transparent, rgba(8, 32, 48, 0.92));
  pointer-events: none;
}
.rc-tab {
  pointer-events: auto;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 104px;
  padding: 8px 6px 6px;
  background: rgba(8, 32, 48, 0.92);
  border: 2px solid rgba(120, 200, 230, 0.35);
  color: #e7f6f8;
  cursor: pointer;
  clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), 0 100%, 0 10px);
}
.rc-tab-lit:hover { border-color: #ffd84d; }
.rc-tab-dim { opacity: 0.45; background: rgba(0, 0, 0, 0.72); }
.rc-tab-dim:hover { opacity: 0.75; }
.rc-tab-locked { opacity: 0.4; cursor: not-allowed; background: rgba(20, 20, 24, 0.9); }
.rc-badge {
  position: absolute;
  top: -6px;
  right: -6px;
  background: #e53935;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  min-width: 18px;
  height: 18px;
  line-height: 18px;
  border-radius: 50%;
  text-align: center;
  z-index: 1;
}
.rc-tab-label { font-size: 13px; font-weight: 700; letter-spacing: 2px; }
.rc-lock { position: absolute; bottom: 4px; right: 6px; font-size: 12px; }
</style>
